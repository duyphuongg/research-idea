"""Etsy tag tools: the tag corpus of tracked apparel listings (cached until the next scan) and the tool results."""

from datetime import timedelta

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from app.analysis.tag_tools import Corpus, Listing, build_titles, daily_new_saves, research_tag, score_tags
from app.keywords import canonical_keyword
from app.models import Keyword, ListingSignal, Product, ProductSnapshot
from app.services.cache import per_scan
from app.services.ip import ip_index
from app.services.niche import FRESH_DAYS, HOT_STATUSES, PRODUCT_TYPES

HOT_LISTINGS = 12
TREND_DAYS = 30
CHUNK = 900  # ids per IN (...) query, under SQLite's parameter limit


def corpus(session: Session) -> Corpus:
    """Apparel Etsy listings seen in the last FRESH_DAYS, with canonical tags; rebuilt when a new scan lands."""
    return per_scan(session, "tag_corpus", _build_corpus)


def _build_corpus(session: Session) -> Corpus:
    anchor = session.scalar(select(func.max(ProductSnapshot.date)))
    rows: list[Listing] = []
    if anchor is not None:
        for pid, tags, status in session.execute(
            select(Product.id, Product.tags, ListingSignal.status)
            .outerjoin(ListingSignal, ListingSignal.product_id == Product.id)
            .where(
                Product.source == "etsy", Product.product_type.in_(PRODUCT_TYPES), Product.tags.is_not(None),
                exists().where(ProductSnapshot.product_id == Product.id,
                               ProductSnapshot.date >= anchor - timedelta(days=FRESH_DAYS)),
            )
        ):
            canon = frozenset(c for c in (canonical_keyword(str(t)) for t in tags or []) if c)
            if canon:
                rows.append(Listing(pid, canon, status in HOT_STATUSES))
    return Corpus.build(rows)


def tag_score(session: Session, tags: list[str]) -> dict:
    c = corpus(session)
    index = ip_index(session)
    scores, total, suggestions = score_tags(tags, c, lambda t: index.check(t)["level"])
    return {
        "score": total,
        "listings_total": len(c.listings),
        "tags": [s.__dict__ for s in scores],
        "suggestions": suggestions,
    }


def _chunks(ids: list[int]):
    for i in range(0, len(ids), CHUNK):
        yield ids[i : i + CHUNK]


def tag_trend(session: Session, ids: list[int]) -> list[dict]:
    """New saves per scan day over the last TREND_DAYS for the given listings."""
    anchor = session.scalar(select(func.max(ProductSnapshot.date)))
    if anchor is None or not ids:
        return []
    since = anchor - timedelta(days=TREND_DAYS)  # one day before the window: the first day's rise needs it
    points: list[tuple[int, object, int]] = []
    for chunk in _chunks(ids):
        points.extend(
            session.execute(
                select(ProductSnapshot.product_id, ProductSnapshot.date, ProductSnapshot.favorites).where(
                    ProductSnapshot.product_id.in_(chunk), ProductSnapshot.date >= since,
                    ProductSnapshot.favorites.is_not(None),
                )
            ).all()
        )
    return daily_new_saves(points)


def main_product_type(session: Session, ids: list[int]) -> str | None:
    counts: dict[str, int] = {}
    for chunk in _chunks(ids):
        for ptype, n in session.execute(
            select(Product.product_type, func.count()).where(Product.id.in_(chunk)).group_by(Product.product_type)
        ):
            counts[ptype] = counts.get(ptype, 0) + n
    return max(counts, key=counts.__getitem__, default=None)


def tag_research(session: Session, tag: str) -> dict:
    """Scan data (listings, hot listings, trend, product type) is cached until the next scan; IP levels, the safe
    title phrases and the keyword link are worked out on every call, so ip_terms.yaml edits and new seeds show."""
    data = per_scan(session, "tag_research", lambda s: _tag_data(s, tag), arg=canonical_keyword(tag) or tag)
    r = data["research"]
    index = ip_index(session)
    keyword_id = session.scalar(select(Keyword.id).where(Keyword.text == r["tag"]))
    phrases = [t["tag"] for t in r["together"] if " " in t["tag"]][:6]
    safe_phrases = [p for p in phrases if index.check(p)["level"] != "red"]
    return {
        "tag": r["tag"], "keyword_id": keyword_id, "ip_level": index.check(r["tag"])["level"],
        "listings": r["listings"], "hot_listings": r["hot_listings"], "lift": r["lift"],
        "together": [{**t, "ip_level": index.check(t["tag"])["level"]} for t in r["together"]],
        "title_phrases": phrases,
        "titles": build_titles(r["tag"], safe_phrases, data["product_type"]) if r["listings"] else [],
        "trend": data["trend"],
        "hot": data["hot"],
    }


def _tag_data(session: Session, tag: str) -> dict:
    c = corpus(session)
    r = research_tag(tag, c)
    hot = []
    if r["hot_ids"]:
        speed = func.coalesce(ListingSignal.momentum, ListingSignal.delta_saves)
        for p, sig in session.execute(
            select(Product, ListingSignal).join(ListingSignal, ListingSignal.product_id == Product.id)
            .where(Product.id.in_(r["hot_ids"]))
            .order_by(speed.is_(None), speed.desc()).limit(HOT_LISTINGS)
        ):
            hot.append({
                "id": p.id, "title": p.title, "url": p.url, "image_url": p.image_url, "price": p.price,
                "currency": p.currency, "status": sig.status, "age_days": sig.age_days,
                "speed": sig.momentum if sig.momentum is not None else sig.delta_saves,
            })
    return {
        "research": r,
        "product_type": main_product_type(session, r["ids"]) if r["listings"] else None,
        "trend": tag_trend(session, r["ids"]),
        "hot": hot,
    }
