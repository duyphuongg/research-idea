"""API for the Etsy browser extension (extension/)."""

import logging
from dataclasses import asdict
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.analysis.listing_signals import load_signals_config
from app.api.deps import get_session
from app.api.schemas import ExtHistoryPoint, ExtListingsOut, ExtShopDetailOut, ExtStatusOut, ExtTrackedOut
from app.clock import utc_today, utcnow
from app.connectors.base import ConnectorError
from app.connectors.etsy import shop_info_from_payload
from app.models import ExtTrackedListing, Product, ProductSnapshot, Shop, ShopSnapshot
from app.pipeline.listing_signals import EtsySignalsClient
from app.pipeline.store import upsert_shop
from app.services.ext import (
    OUT_OF_SCOPE, OutOfScope, QuotaState, cached_payloads, empty, from_db, from_payload, parse_ids, shop_stats,
    store_payloads, track_listing,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/ext")
HISTORY_DAYS = 90


def quota(request: Request) -> QuotaState:
    return request.app.state.etsy_quota


def quota_low(request: Request) -> bool:
    return quota(request).low(load_signals_config().quota_reserve)


def api_key(request: Request) -> str | None:
    return request.app.state.settings.etsy_api_key


async def fetch_live(request: Request, ids: list[str]) -> tuple[dict[str, dict | None], str | None]:
    """Etsy payloads by id (None = not returned) and an error message when the call failed."""
    key = api_key(request)
    if not key:
        return {}, "ETSY_API_KEY chưa được cấu hình"
    found: dict[str, dict | None] = {}
    try:
        async with EtsySignalsClient(key) as client:
            for start in range(0, len(ids), 100):
                chunk = ids[start:start + 100]
                results = await client.fetch_listings(chunk)
                by_id = {str(item["listing_id"]): item for item in results if item.get("listing_id") is not None}
                found.update({i: by_id.get(i) for i in chunk})
            if client.remaining_today is not None:
                quota(request).remaining_today = client.remaining_today
    except ConnectorError as exc:
        logger.warning("Extension live lookup failed: %s", exc)
        return found, f"Etsy lỗi: {exc}"
    return found, None


@router.get("/listings", response_model=ExtListingsOut)
async def listings(request: Request, ids: str = Query(...), session: Session = Depends(get_session)):
    try:
        wanted = parse_ids(ids)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    today, now = utc_today(), utcnow()
    stats = from_db(session, wanted, today)
    rest = [i for i in wanted if i not in stats]
    cached = cached_payloads(session, rest, now)
    payloads: dict[str, tuple[dict | None, str, object]] = {
        i: (payload, "cache", at) for i, (payload, at) in cached.items()}
    missing = [i for i in rest if i not in cached]
    live_error = None
    low = quota_low(request)
    if missing and not low:
        live, live_error = await fetch_live(request, missing)
        if live:
            store_payloads(session, live, now)
            session.commit()
        payloads.update({i: (p, "live", now) for i, p in live.items()})
        low = quota_low(request)
    shop_ids = sorted({int(p["shop"]["shop_id"]) for p, _, _ in payloads.values()
                       if p and isinstance(p.get("shop"), dict) and p["shop"].get("shop_id") is not None})
    shops = shop_stats(session, shop_ids)
    for i, (payload, source, at) in payloads.items():
        stats[i] = from_payload(payload, today, shops, source, at) if payload else empty(i)
    return {"listings": [asdict(stats.get(i) or empty(i)) for i in wanted], "quota_low": low,
            "live_error": live_error}


@router.get("/listings/{listing_id}/history", response_model=list[ExtHistoryPoint])
def history(listing_id: str, session: Session = Depends(get_session)):
    product_id = session.scalar(select(Product.id).where(Product.source == "etsy",
                                                         Product.external_id == listing_id))
    if product_id is None:
        return []
    since = utc_today() - timedelta(days=HISTORY_DAYS)
    rows = session.scalars(select(ProductSnapshot).where(
        ProductSnapshot.product_id == product_id, ProductSnapshot.date >= since).order_by(ProductSnapshot.date))
    return [{"date": r.date, "views": r.views, "favorites": r.favorites} for r in rows]


@router.get("/status", response_model=ExtStatusOut)
def status(request: Request):
    return {"ok": True, "remaining_today": quota(request).remaining_today, "quota_low": quota_low(request)}


def require_key(request: Request) -> str:
    key = api_key(request)
    if not key:
        raise HTTPException(503, "ETSY_API_KEY chưa được cấu hình")
    return key


async def listing_payload(request: Request, session: Session, listing_id: str) -> dict:
    cached = cached_payloads(session, [listing_id], utcnow()).get(listing_id)
    if cached and cached[0]:
        payload = cached[0]
        if isinstance(payload.get("shop"), dict) and isinstance(payload.get("price"), dict):
            return payload
    require_key(request)
    live, error = await fetch_live(request, [listing_id])
    if error:
        raise HTTPException(502, error)
    if not live.get(listing_id):
        raise HTTPException(404, "Etsy không trả về listing này")
    return live[listing_id]


@router.post("/track/listings/{listing_id}")
async def track_listing_route(listing_id: str, request: Request, session: Session = Depends(get_session)):
    payload = await listing_payload(request, session, listing_id)
    try:
        track_listing(session, payload, utc_today())
    except OutOfScope as exc:
        raise HTTPException(422, str(exc)) from exc
    session.commit()
    return {"tracked": True}


@router.delete("/track/listings/{listing_id}")
def untrack_listing(listing_id: str, session: Session = Depends(get_session)):
    product_id = session.scalar(select(Product.id).where(Product.source == "etsy",
                                                         Product.external_id == listing_id))
    if product_id is not None:
        row = session.get(ExtTrackedListing, product_id)
        if row is not None:
            session.delete(row)
            session.commit()
    return {"tracked": False}


@router.get("/tracked", response_model=list[ExtTrackedOut])
def tracked(limit: int = Query(10, ge=1, le=100), session: Session = Depends(get_session)):
    rows = session.execute(
        select(Product, ExtTrackedListing.added_at)
        .join(ExtTrackedListing, ExtTrackedListing.product_id == Product.id)
        .order_by(ExtTrackedListing.added_at.desc()).limit(limit))
    return [{"listing_id": p.external_id, "title": p.title, "image_url": p.image_url, "added_at": at}
            for p, at in rows]


@router.post("/track/shops/{shop_id}")
async def track_shop(shop_id: int, request: Request, session: Session = Depends(get_session)):
    shop = session.get(Shop, shop_id)
    if shop is None:
        key = require_key(request)
        try:
            async with EtsySignalsClient(key) as client:
                payload = await client.get_shop(shop_id)
                if client.remaining_today is not None:
                    quota(request).remaining_today = client.remaining_today
        except ConnectorError as exc:
            raise HTTPException(502, f"Etsy lỗi: {exc}") from exc
        info = shop_info_from_payload(payload)
        if info is None:
            raise HTTPException(422, OUT_OF_SCOPE)
        shop = upsert_shop(session, info, utc_today())
    shop.watched_at = utcnow()
    session.commit()
    return {"tracked": True}


@router.delete("/track/shops/{shop_id}")
def untrack_shop(shop_id: int, session: Session = Depends(get_session)):
    shop = session.get(Shop, shop_id)
    if shop is not None:
        shop.watched_at = None
        session.commit()
    return {"tracked": False}


@router.get("/shops/by-name/{name}", response_model=ExtShopDetailOut)
async def shop_by_name(name: str, request: Request, session: Session = Depends(get_session)):
    low = quota_low(request)
    shop = session.scalar(select(Shop).where(func.lower(Shop.name) == name.lower()))
    if shop is not None:
        stats = shop_stats(session, [shop.id])[shop.id]
        since = utc_today() - timedelta(days=HISTORY_DAYS)
        points = session.scalars(select(ShopSnapshot).where(
            ShopSnapshot.shop_id == shop.id, ShopSnapshot.date >= since).order_by(ShopSnapshot.date))
        return {"id": shop.id, "name": shop.name, "url": shop.url, "sold_count": stats.sold_count,
                "sold_per_day_7d": stats.sold_per_day_7d, "tracked": stats.tracked, "source": "db",
                "history": [{"date": p.date, "sold_count": p.sold_count} for p in points], "quota_low": low}
    if low:
        raise HTTPException(404, "Shop chưa có trong Radar và hôm nay đã gần hết quota Etsy")
    key = require_key(request)
    try:
        async with EtsySignalsClient(key) as client:
            payload = await client.find_shop(name)
            if client.remaining_today is not None:
                quota(request).remaining_today = client.remaining_today
    except ConnectorError as exc:
        raise HTTPException(502, f"Etsy lỗi: {exc}") from exc
    if payload is None:
        raise HTTPException(404, "Không tìm thấy shop trên Etsy")
    return {"id": int(payload["shop_id"]), "name": payload.get("shop_name") or name, "url": payload.get("url"),
            "sold_count": payload.get("transaction_sold_count"), "sold_per_day_7d": None, "tracked": False,
            "source": "live", "history": [], "quota_low": quota_low(request)}
