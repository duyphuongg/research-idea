"""Etsy tag tools: the tag corpus of tracked apparel listings (cached per scan date) and the tool results."""

from datetime import timedelta

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from app.analysis.tag_tools import Corpus, Listing, research_tag, score_tags
from app.keywords import canonical_keyword
from app.models import Keyword, ListingSignal, Product, ProductSnapshot
from app.services.ip import ip_index
from app.services.niche import FRESH_DAYS, HOT_STATUSES, PRODUCT_TYPES

HOT_LISTINGS = 12
_cache: dict[str, tuple[object, Corpus]] = {}


def corpus(session: Session) -> Corpus:
    """Apparel Etsy listings seen in the last FRESH_DAYS, with canonical tags; rebuilt when a new scan lands."""
    anchor = session.scalar(select(func.max(ProductSnapshot.date)))
    key = str(session.get_bind().url)
    hit = _cache.get(key)
    if hit and hit[0] == anchor:
        return hit[1]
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
    built = Corpus.build(rows)
    _cache[key] = (anchor, built)
    return built


def clear_cache() -> None:
    _cache.clear()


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


def tag_research(session: Session, tag: str) -> dict:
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
    index = ip_index(session)
    keyword_id = session.scalar(select(Keyword.id).where(Keyword.text == r["tag"]))
    return {
        "tag": r["tag"], "keyword_id": keyword_id, "ip_level": index.check(r["tag"])["level"],
        "listings": r["listings"], "hot_listings": r["hot_listings"], "lift": r["lift"],
        "together": [{**t, "ip_level": index.check(t["tag"])["level"]} for t in r["together"]],
        "title_phrases": [t["tag"] for t in r["together"] if " " in t["tag"]][:6],
        "hot": hot,
    }
