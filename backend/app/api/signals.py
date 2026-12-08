from collections import defaultdict
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.orm import Session

from app.analysis.listing_signals import BREAKOUT_STATUSES, SIGNAL_STATUSES, load_signals_config
from app.analysis.us_calendar import load_calendar
from app.analysis.velocity import SnapshotPoint, spark_values
from app.api.deps import get_session
from app.api.schemas import HotTag, SignalItem, SignalPage, SignalTag
from app.keywords import canonical_keyword
from app.models import Keyword, ListingSignal, Product, ProductSnapshot
from app.services.ip import ip_index
from app.services.tools import corpus
from app.services.watchlist import keyword_regex, listing_keyword_filter

router = APIRouter(prefix="/api")

SIGNAL_GROUP = BREAKOUT_STATUSES  # "Đang lên": rising now; proven sellers have their own tab
VISIBLE = tuple(s for s in SIGNAL_STATUSES if s != "gone")
PRODUCT_TYPES = ("tshirt", "sweatshirt", "hoodie")
SPEED = func.coalesce(ListingSignal.momentum, ListingSignal.delta_saves)  # the saves/day the status is judged on


def occasion_filter(key: str):
    """Title or a tag names one of the calendar event's theme words (whole words)."""
    event = next((e for e in load_calendar().events if e.key == key), None)
    if event is None or not event.theme_words:
        raise HTTPException(422, f"invalid occasion: {key}")
    pattern = "(?i)" + "|".join(f"(?:{keyword_regex(w)})" for w in event.theme_words)
    return or_(Product.title.regexp_match(pattern), cast(Product.tags, String).regexp_match(pattern))


def ip_red_ids(session: Session, where: list, ignore: tuple[str, ...]) -> list[int]:
    """Listings whose title names a red IP term other than the ignored ones (blank shirt brands)."""
    index = ip_index(session)
    skip = set(ignore)
    rows = session.execute(
        select(Product.id, Product.title).join(ListingSignal, ListingSignal.product_id == Product.id).where(*where)
    )
    return [
        pid for pid, title in rows
        if any(h["level"] == "red" and h["term"] not in skip for h in index.check(title)["hits"])
    ]


@router.get("/signals", response_model=SignalPage)
def list_signals(
    status: str = "signals",
    max_age: int | None = Query(None, ge=1),
    keyword: str | None = None,
    product_type: Literal["tshirt", "sweatshirt", "hoodie"] | None = None,
    occasion: str | None = None,
    min_price: float | None = Query(None, ge=0),
    max_price: float | None = Query(None, ge=0),
    min_speed: float | None = Query(None, ge=0),
    min_dsr: float | None = Query(None, ge=0, le=1),
    shop: str | None = None,
    hide_ip: bool = False,
    per_shop: int | None = Query(None, ge=1, le=20),
    sort: Literal["speed", "new_hot", "heating", "delta_saves", "momentum", "dsr", "delta_views", "newest"] = "speed",
    limit: int = Query(60, ge=1, le=200),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_session),
) -> SignalPage:
    if status == "signals":
        statuses = SIGNAL_GROUP
    elif status == "all":
        statuses = VISIBLE
    elif status in SIGNAL_STATUSES:
        statuses = (status,)
    else:
        raise HTTPException(422, f"invalid status: {status}")

    latest = session.scalar(select(func.max(ListingSignal.updated_on)))
    if latest is None:
        return SignalPage(updated_on=None, counts={}, total=0, items=[])

    config = load_signals_config()
    base = [ListingSignal.updated_on == latest]
    if keyword:
        base.append(listing_keyword_filter(keyword, config.seed_query_suffix))
    if product_type:
        base.append(Product.product_type == product_type)
    if occasion:
        base.append(occasion_filter(occasion))
    if min_price is not None:
        base.append(Product.price >= min_price)
    if max_price is not None:
        base.append(Product.price <= max_price)
    if min_speed is not None:
        base.append(SPEED >= min_speed)
    if min_dsr is not None:
        base.append(ListingSignal.dsr >= min_dsr)
    if shop:
        base.append(func.lower(Product.shop_name) == shop.strip().lower())
    if hide_ip:
        red = ip_red_ids(session, [*base, ListingSignal.status != "gone"], config.ip_hide_ignore)
        if red:
            base.append(ListingSignal.product_id.not_in(red))
    count_rows = session.execute(
        select(ListingSignal.status, func.count())
        .select_from(ListingSignal)
        .join(Product, Product.id == ListingSignal.product_id)
        .where(*base, ListingSignal.status != "gone")
        .group_by(ListingSignal.status)
    ).all()
    counts = {s: n for s, n in count_rows}

    filters = [*base, ListingSignal.status.in_(statuses)]
    if max_age is not None:
        filters.append(ListingSignal.age_days <= max_age)

    if sort == "newest":
        order = [Product.listed_at.is_(None), Product.listed_at.desc()]
    elif sort == "new_hot":  # newest breakout/steady runs first, fastest first within a day
        order = [ListingSignal.hot_since.is_(None), ListingSignal.hot_since.desc(), SPEED.is_(None), SPEED.desc()]
    elif sort == "speed":  # 7-day steady rate, else the 1-day change
        order = [SPEED.is_(None), SPEED.desc()]
    else:
        col = getattr(ListingSignal, sort)
        order = [col.is_(None), col.desc()]

    if per_shop is not None:  # the best `per_shop` listings of each shop under the chosen sort
        ranked = (
            select(
                ListingSignal.product_id,
                func.row_number().over(
                    partition_by=func.coalesce(Product.shop_name, cast(Product.id, String)),
                    order_by=[*order, Product.id],
                ).label("rn"),
            )
            .join(Product, Product.id == ListingSignal.product_id)
            .where(*filters)
            .subquery()
        )
        filters.append(ListingSignal.product_id.in_(select(ranked.c.product_id).where(ranked.c.rn <= per_shop)))

    total = session.scalar(
        select(func.count()).select_from(ListingSignal)
        .join(Product, Product.id == ListingSignal.product_id).where(*filters)
    ) or 0
    rows = session.execute(
        select(ListingSignal, Product)
        .join(Product, Product.id == ListingSignal.product_id)
        .where(*filters)
        .order_by(*order, Product.id)
        .limit(limit)
        .offset(offset)
    ).all()

    tags_by_row = [[str(t) for t in (p.tags or [])] for _, p in rows]
    wanted = {x for tags in tags_by_row for t in tags for x in (canonical_keyword(t), t)}
    kw_ids = (
        dict(session.execute(select(Keyword.text, Keyword.id).where(Keyword.text.in_(wanted))).all())
        if wanted
        else {}
    )

    points: dict[int, list[SnapshotPoint]] = defaultdict(list)
    for snap in session.scalars(
        select(ProductSnapshot).where(ProductSnapshot.product_id.in_([p.id for _, p in rows]))
    ):
        points[snap.product_id].append(SnapshotPoint(snap.date, snap.reviews, snap.favorites, snap.views))

    index = ip_index(session)
    items = []
    for (sig, p), tags in zip(rows, tags_by_row):
        ip = index.check(p.title)
        items.append(
            SignalItem(
                product_id=p.id, title=p.title, url=p.url, image_url=p.image_url,
                shop_name=p.shop_name, shop_sold_count=p.shop_sold_count,
                price=p.price, currency=p.currency, product_type=p.product_type,
                listed_at=p.listed_at, age_days=sig.age_days, views=sig.views,
                saves=sig.saves, delta_views=sig.delta_views, delta_saves=sig.delta_saves,
                dsr=sig.dsr, status=sig.status, discovery_query=sig.discovery_query,
                tags=[
                    SignalTag(tag=t, keyword_id=kw_ids.get(canonical_keyword(t), kw_ids.get(t)))
                    for t in tags
                ],
                spark=spark_values(points[p.id], "favorites"),
                momentum=sig.momentum,
                spike=sig.momentum is not None and (sig.top_share or 0) > config.momentum.spike_share,
                ip_level=ip["level"],
                ip_terms=[h["term"] for h in ip["hits"]],
                hot_since=sig.hot_since,
                heating=sig.heating,
            )
        )
    return SignalPage(
        updated_on=latest, counts=counts, total=total, items=items, missing_days=missing_days(session, latest)
    )


MISSING_WINDOW = 7


def missing_days(session: Session, latest: date) -> list[date]:
    """Days in the week up to `latest` on which no listing got a snapshot (the scan did not run)."""
    start = latest - timedelta(days=MISSING_WINDOW - 1)
    seen = set(session.scalars(
        select(ProductSnapshot.date).where(ProductSnapshot.date >= start, ProductSnapshot.date <= latest).distinct()
    ))
    first = session.scalar(select(func.min(ProductSnapshot.date)))
    return [
        d for d in (start + timedelta(days=i) for i in range(MISSING_WINDOW))
        if d not in seen and first is not None and d > first
    ]


HOT_TAGS = 15


@router.get("/signals/hot-tags", response_model=list[HotTag])
def hot_tags(limit: int = Query(HOT_TAGS, ge=1, le=50), session: Session = Depends(get_session)) -> list[HotTag]:
    """Tags most used by listings rising now or proven sellers (breakout / steady / graduated)."""
    ranked = sorted(corpus(session).hot_count.items(), key=lambda kv: (-kv[1], kv[0]))
    return [HotTag(tag=t, hot_listings=n) for t, n in ranked[:limit]]
