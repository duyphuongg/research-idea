"""Numbers for the browser extension: DB first, then a 6-hour cache of live Etsy lookups."""

import html
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.clock import utcnow
from app.connectors.etsy import _created_at, _tags, _to_product
from app.models import ExtListingCache, ExtTrackedListing, ListingSignal, Product, ProductSnapshot
from app.pipeline.listing_signals import trim_images
from app.pipeline.store import upsert_product
from app.services.shops import shop_metrics, window_delta

CACHE_TTL = timedelta(hours=6)
CACHE_KEEP = timedelta(days=1)  # rows older than this are deleted whenever new ones are stored
MAX_IDS = 100
FRESH_DAYS = 1  # a DB product answers only when its latest snapshot is at most this old
HISTORY_DAYS = 10
OUT_OF_SCOPE = "Ngoài phạm vi Radar (áo POD, shop Mỹ, giá USD) nên không theo dõi được."


@dataclass
class ShopStats:
    id: int | None
    name: str | None
    sold_count: int | None
    sold_per_day_7d: float | None  # estimate from daily shop snapshots
    tracked: bool


@dataclass
class ListingStats:
    listing_id: str
    title: str | None
    price: float | None
    currency: str | None
    views: int | None
    favorites: int | None
    age_days: int | None
    views_per_day: float | None
    d1_views: int | None
    d7_views: int | None
    d1_favorites: int | None
    d7_favorites: int | None
    tags: list[str]
    shop: ShopStats | None
    tracked: bool
    source: str | None  # db | cache | live | None (Etsy did not return it)
    updated_at: datetime | None


QUOTA_MAX_AGE = timedelta(hours=1)


@dataclass
class QuotaState:
    """Last x-remaining-today the API process saw (scans run elsewhere; Etsy's header counts their use too).

    The value is unknown again once an hour has passed or the UTC date changed, so a low reading never latches.
    """

    clock: Callable[[], datetime] = utcnow
    _value: int | None = None
    _seen_at: datetime | None = None

    def record(self, remaining: int | None) -> None:
        if remaining is not None:
            self._value, self._seen_at = remaining, self.clock()

    @property
    def remaining_today(self) -> int | None:
        if self._value is None or self._seen_at is None:
            return None
        now = self.clock()
        if now.date() != self._seen_at.date() or now - self._seen_at >= QUOTA_MAX_AGE:
            return None
        return self._value

    def low(self, reserve: int) -> bool:
        remaining = self.remaining_today
        return remaining is not None and remaining < reserve


def parse_ids(raw: str) -> list[str]:
    ids = list(dict.fromkeys(part.strip() for part in raw.split(",") if part.strip().isdigit()))
    if len(ids) > MAX_IDS:
        raise ValueError(f"at most {MAX_IDS} ids")
    return ids


def empty(listing_id: str) -> ListingStats:
    return ListingStats(listing_id, None, None, None, None, None, None, None, None, None, None, None, [], None,
                        False, None, None)


def _age_and_rate(listed_at: datetime | None, views: int | None, today: date) -> tuple[int | None, float | None]:
    if listed_at is None:
        return None, None
    age = max(1, (today - listed_at.date()).days)
    return age, (round(views / age, 2) if views is not None else None)


def _delta_value(points: list[tuple[date, int | None]], latest: date, days: int) -> int | None:
    delta = window_delta(points, latest, days)
    return delta.value if delta is not None else None


def shop_stats(session: Session, shop_ids: list[int]) -> dict[int, ShopStats]:
    if not shop_ids:
        return {}
    out: dict[int, ShopStats] = {}
    for m in shop_metrics(session, shop_ids):
        per_day = None
        if m.sales_7d is not None and m.sales_7d.days > 0:
            per_day = round(m.sales_7d.value / m.sales_7d.days, 1)
        out[m.shop.id] = ShopStats(m.shop.id, m.shop.name, m.sold_count, per_day, m.shop.watched_at is not None)
    return out


def _tracked_product_ids(session: Session, product_ids: list[int]) -> set[int]:
    if not product_ids:
        return set()
    return set(session.scalars(
        select(ExtTrackedListing.product_id).where(ExtTrackedListing.product_id.in_(product_ids))))


def from_db(session: Session, ids: list[str], today: date) -> dict[str, ListingStats]:
    products = list(session.scalars(
        select(Product).where(Product.source == "etsy", Product.external_id.in_(ids))))
    if not products:
        return {}
    by_id = {p.id: p for p in products}
    since = today - timedelta(days=HISTORY_DAYS)
    snaps: dict[int, list[ProductSnapshot]] = {pid: [] for pid in by_id}
    for snap in session.scalars(
        select(ProductSnapshot)
        .where(ProductSnapshot.product_id.in_(list(by_id)), ProductSnapshot.date >= since)
        .order_by(ProductSnapshot.date)
    ):
        snaps[snap.product_id].append(snap)
    tracked = _tracked_product_ids(session, list(by_id))
    shops = shop_stats(session, sorted({p.shop_id for p in products if p.shop_id is not None}))
    out: dict[str, ListingStats] = {}
    for pid, product in by_id.items():
        history = snaps[pid]
        if not history or history[-1].date < today - timedelta(days=FRESH_DAYS):
            continue
        last = history[-1]
        views_pts = [(s.date, s.views) for s in history]
        fav_pts = [(s.date, s.favorites) for s in history]
        age, rate = _age_and_rate(product.listed_at, last.views, today)
        out[product.external_id] = ListingStats(
            listing_id=product.external_id, title=product.title, price=product.price, currency=product.currency,
            views=last.views, favorites=last.favorites, age_days=age, views_per_day=rate,
            d1_views=_delta_value(views_pts, last.date, 1), d7_views=_delta_value(views_pts, last.date, 7),
            d1_favorites=_delta_value(fav_pts, last.date, 1), d7_favorites=_delta_value(fav_pts, last.date, 7),
            tags=list(product.tags or []), shop=shops.get(product.shop_id) if product.shop_id else None,
            tracked=pid in tracked, source="db", updated_at=datetime.combine(last.date, datetime.min.time()),
        )
    return out


def from_payload(
    listing: dict[str, Any], today: date, shops: dict[int, ShopStats], source: str, fetched_at: datetime
) -> ListingStats:
    price = listing.get("price") or {}
    amount, divisor = price.get("amount"), price.get("divisor") or 1
    age, rate = _age_and_rate(_created_at(listing), listing.get("views"), today)
    shop_obj = listing.get("shop") or {}
    shop = None
    if shop_obj.get("shop_id") is not None:
        sid = int(shop_obj["shop_id"])
        known = shops.get(sid)
        shop = ShopStats(
            id=sid, name=shop_obj.get("shop_name"),
            sold_count=shop_obj.get("transaction_sold_count"),
            sold_per_day_7d=known.sold_per_day_7d if known else None,
            tracked=known.tracked if known else False,
        )
    return ListingStats(
        listing_id=str(listing["listing_id"]),
        title=html.unescape(listing.get("title") or "").strip() or None,
        price=round(amount / divisor, 2) if amount is not None else None,
        currency=price.get("currency_code"),
        views=listing.get("views"), favorites=listing.get("num_favorers"), age_days=age, views_per_day=rate,
        d1_views=None, d7_views=None, d1_favorites=None, d7_favorites=None,
        tags=_tags(listing), shop=shop, tracked=False, source=source, updated_at=fetched_at,
    )


def cached_payloads(session: Session, ids: list[str], now: datetime) -> dict[str, tuple[dict | None, datetime]]:
    if not ids:
        return {}
    rows = session.scalars(select(ExtListingCache).where(
        ExtListingCache.listing_id.in_(ids), ExtListingCache.fetched_at >= now - CACHE_TTL))
    found = {r.listing_id: (r.payload, r.fetched_at) for r in rows}
    return {i: found[i] for i in ids if i in found}


def store_payloads(session: Session, payloads: dict[str, dict | None], now: datetime) -> None:
    session.execute(delete(ExtListingCache).where(ExtListingCache.fetched_at < now - CACHE_KEEP))
    for listing_id, payload in payloads.items():
        session.merge(ExtListingCache(
            listing_id=listing_id, payload=trim_images(dict(payload)) if payload else None, fetched_at=now))
    session.flush()


class OutOfScope(Exception):
    pass


def track_listing(session: Session, payload: dict[str, Any], today: date) -> Product:
    """Store the listing with today's snapshot and mark it for daily refresh by the scans."""
    item = _to_product(payload, None, 0)
    if item is None:
        raise OutOfScope(OUT_OF_SCOPE)
    product = upsert_product(session, item, today)
    signal = session.get(ListingSignal, product.id)
    if signal is None:
        session.add(ListingSignal(product_id=product.id, discovered_on=today, discovery_query="extension",
                                  status="calibrating"))
    elif signal.status == "gone":
        signal.status = "calibrating"
    if session.get(ExtTrackedListing, product.id) is None:
        session.add(ExtTrackedListing(product_id=product.id, added_at=utcnow()))
    session.flush()
    return product
