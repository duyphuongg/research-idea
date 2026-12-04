"""Ngách mới nổi: build topics from tracked Etsy listings after each scan, and read them back for the API."""

import zlib
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.analysis.product_type import is_digital_listing
from app.analysis.topics import ListingGain, TopicsConfig, build_topics, load_topics_config
from app.analysis.topic_lifecycle import lifecycle, membership
from app.keywords import canonical_keyword
from app.models import ListingSignal, Product, ProductSnapshot, TopicSnapshot
from app.services.ip import ip_index
from app.services.shops import window_delta

WINDOW_DAYS = 7
MIN_SPAN_DAYS = 3  # a gain over fewer days is too noisy to scale to a week
HISTORY_DAYS = 2 * WINDOW_DAYS + 2  # this week, the week before, and slack for a missed scan
FRESH_DAYS = 1  # a listing not refreshed this recently (no longer tracked) is left out
SERIES_DAYS = 30
SAMPLE_PRODUCTS = 4


def topic_subject_id(key: str) -> int:
    """Stable positive int for a topic key (alerts need an integer subject id)."""
    return zlib.crc32(key.encode()) & 0x7FFFFFFF


def _scaled(points: list[tuple[date, int | None]], end: date) -> float | None:
    delta = window_delta(points, end, WINDOW_DAYS)
    if delta is None or delta.days < MIN_SPAN_DAYS:
        return None
    return max(0.0, delta.value * WINDOW_DAYS / delta.days)


def listing_gains(session: Session) -> list[ListingGain]:
    """Saves gained this week and last week by every recently refreshed, tagged, unlicensed Etsy listing."""
    ref = session.scalar(select(func.max(ProductSnapshot.date)))
    if ref is None:
        return []
    products = {
        pid: (shop_id, tags)
        for pid, shop_id, tags, title, licensed in session.execute(
            select(Product.id, Product.shop_id, Product.tags, Product.title, Product.licensed)
            .where(Product.source == "etsy", Product.tags.is_not(None))
        )
        if tags and not licensed and not is_digital_listing(title)
    }
    points: dict[int, list[tuple[date, int | None]]] = defaultdict(list)
    for pid, d, fav in session.execute(
        select(ProductSnapshot.product_id, ProductSnapshot.date, ProductSnapshot.favorites)
        .where(ProductSnapshot.date >= ref - timedelta(days=HISTORY_DAYS), ProductSnapshot.favorites.is_not(None))
        .order_by(ProductSnapshot.product_id, ProductSnapshot.date)
    ):
        if pid in products:
            points[pid].append((d, fav))
    out = []
    for pid, pts in points.items():
        if pts[-1][0] < ref - timedelta(days=FRESH_DAYS):
            continue
        gain = _scaled(pts, ref)
        if gain is None:
            continue
        reaches_back = pts[0][0] <= ref - timedelta(days=2 * WINDOW_DAYS)
        prev = _scaled(pts, ref - timedelta(days=WINDOW_DAYS)) if reaches_back else None
        shop_id, tags = products[pid]
        out.append(ListingGain(pid, shop_id, tuple(str(t) for t in tags), gain, prev))
    return out


def compute_topics(session: Session, today: date, cfg: TopicsConfig | None = None) -> list[TopicSnapshot]:
    """Replace today's topic rows with a fresh build."""
    cfg = cfg or load_topics_config()
    topics = build_topics(listing_gains(session), cfg)
    session.execute(delete(TopicSnapshot).where(TopicSnapshot.date == today))
    index = ip_index(session)
    rows = [
        TopicSnapshot(
            date=today, key=t.key, rank=rank, aliases=list(t.aliases), listings=t.listings, shops=t.shops,
            rising=t.rising, gain_7d=round(t.gain_7d, 2),
            prev_gain_7d=round(t.prev_gain_7d, 2) if t.prev_gain_7d is not None else None,
            score=round(t.score, 4), product_ids=list(t.product_ids), ip_level=index.check(t.key)["level"],
        )
        for rank, t in enumerate(topics, start=1)
    ]
    session.add_all(rows)
    session.flush()
    return rows


def latest_topics(session: Session, cfg: TopicsConfig | None = None) -> dict:
    """The newest scan date's topics with `new` flags, score series and sample products."""
    cfg = cfg or load_topics_config()
    latest = session.scalar(select(func.max(TopicSnapshot.date)))
    if latest is None:
        return {"date": None, "items": []}
    rows = list(session.scalars(select(TopicSnapshot).where(TopicSnapshot.date == latest).order_by(TopicSnapshot.rank)))
    keys = [r.key for r in rows]
    since = latest - timedelta(days=cfg.new_lookback_days)
    earlier = set(session.scalars(
        select(TopicSnapshot.key).where(TopicSnapshot.date >= since, TopicSnapshot.date < latest).distinct()
    ))
    has_history = session.scalar(select(func.min(TopicSnapshot.date))) < latest
    series: dict[str, list[tuple[date, float]]] = defaultdict(list)
    for key, d, score in session.execute(
        select(TopicSnapshot.key, TopicSnapshot.date, TopicSnapshot.score)
        .where(TopicSnapshot.key.in_(keys), TopicSnapshot.date > latest - timedelta(days=SERIES_DAYS))
        .order_by(TopicSnapshot.date)
    ):
        series[key].append((d, score))
    wanted = {pid for r in rows for pid in (r.product_ids or [])[:SAMPLE_PRODUCTS]}
    products = {
        p.id: p for p in session.scalars(select(Product).where(Product.id.in_(wanted)))
    } if wanted else {}
    items = []
    for r in rows:
        growth = r.gain_7d / r.prev_gain_7d - 1 if r.prev_gain_7d else None
        items.append({
            "key": r.key, "rank": r.rank, "aliases": r.aliases or [], "listings": r.listings, "shops": r.shops,
            "rising": r.rising, "gain_7d": r.gain_7d, "prev_gain_7d": r.prev_gain_7d, "growth": growth,
            "score": r.score, "ip_level": r.ip_level,
            "new": has_history and r.key not in earlier,
            "series": [{"date": d, "score": s} for d, s in series[r.key]],
            "products": [
                {"id": p.id, "title": p.title, "url": p.url, "image_url": p.image_url}
                for pid in (r.product_ids or [])[:SAMPLE_PRODUCTS] if (p := products.get(pid)) is not None
            ],
        })
    return {"date": latest, "items": items}


DETAIL_MEMBERS = 60
DETAIL_TAGS = 15
DETAIL_SHOPS = 10


def _member(p: Product, sig: ListingSignal | None, joined: set[int]) -> dict:
    speed = None
    if sig is not None:
        speed = sig.momentum if sig.momentum is not None else sig.delta_saves
    return {
        "id": p.id, "title": p.title, "url": p.url, "image_url": p.image_url, "price": p.price,
        "currency": p.currency, "shop_id": p.shop_id, "shop_name": p.shop_name,
        "saves": sig.saves if sig is not None else None, "speed": speed,
        "status": sig.status if sig is not None else None,
        "age_days": sig.age_days if sig is not None else None,
        "new": p.id in joined,
    }


def topic_detail(session: Session, key: str, cfg: TopicsConfig | None = None) -> dict | None:
    """One niche on the newest scan date: lifecycle, daily history, member listings, joined/left, shops, tags."""
    cfg = cfg or load_topics_config()
    latest = session.scalar(select(func.max(TopicSnapshot.date)))
    if latest is None:
        return None
    row = session.scalar(select(TopicSnapshot).where(TopicSnapshot.date == latest, TopicSnapshot.key == key))
    if row is None:
        return None
    history = list(session.scalars(
        select(TopicSnapshot).where(TopicSnapshot.key == key, TopicSnapshot.date > latest - timedelta(days=90))
        .order_by(TopicSnapshot.date)
    ))
    history_start = session.scalar(select(func.min(TopicSnapshot.date)))
    growth = row.gain_7d / row.prev_gain_7d - 1 if row.prev_gain_7d else None
    life = lifecycle([(h.date, h.score) for h in history], growth, history_start)

    ids = [int(i) for i in (row.product_ids or [])]
    prev = history[-2] if len(history) >= 2 else None
    prev_ids = [int(i) for i in (prev.product_ids or [])] if prev is not None else None
    diff = membership(ids, prev_ids, prev is not None and len(prev_ids or []) >= prev.listings)
    joined = set(diff.joined) if diff else set()

    wanted = set(ids[:DETAIL_MEMBERS]) | set(diff.left[:12] if diff else ())
    products = {p.id: p for p in session.scalars(select(Product).where(Product.id.in_(wanted)))} if wanted else {}
    signals = {
        s.product_id: s for s in session.scalars(select(ListingSignal).where(ListingSignal.product_id.in_(wanted)))
    } if wanted else {}

    # Shops and tags over every member (light columns only).
    shop_count: dict[tuple[int | None, str | None], int] = defaultdict(int)
    tag_count: dict[str, int] = defaultdict(int)
    skip = {key, *(row.aliases or [])}
    for pid, shop_id, shop_name, tags in session.execute(
        select(Product.id, Product.shop_id, Product.shop_name, Product.tags).where(Product.id.in_(ids))
    ):
        shop_count[(shop_id, shop_name)] += 1
        for t in {canonical_keyword(str(t)) for t in (tags or [])}:
            if t and t not in skip and not set(t.split()) <= cfg.generic_words:
                tag_count[t] += 1

    return {
        "key": row.key, "date": latest, "rank": row.rank, "aliases": row.aliases or [], "listings": row.listings,
        "shops": row.shops, "rising": row.rising, "gain_7d": row.gain_7d, "prev_gain_7d": row.prev_gain_7d,
        "growth": growth, "score": row.score, "ip_level": row.ip_level,
        "stage": life.stage, "first_seen": life.first_seen, "days_present": life.days_present,
        "series": [{"date": h.date, "score": h.score, "rank": h.rank, "listings": h.listings} for h in history],
        "members": [_member(products[i], signals.get(i), joined) for i in ids[:DETAIL_MEMBERS] if i in products],
        "joined": len(diff.joined) if diff else None,
        "left": (
            [_member(products[i], signals.get(i), set()) for i in diff.left[:12] if i in products] if diff else None
        ),
        "left_count": len(diff.left) if diff else None,
        "top_shops": [
            {"shop_id": sid, "name": name or "—", "listings": n}
            for (sid, name), n in sorted(shop_count.items(), key=lambda kv: (-kv[1], kv[0][1] or ""))[:DETAIL_SHOPS]
        ],
        "related_tags": [
            {"tag": t, "listings": n}
            for t, n in sorted(tag_count.items(), key=lambda kv: (-kv[1], kv[0]))[:DETAIL_TAGS]
            if n >= 2
        ],
    }
