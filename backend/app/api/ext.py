"""API for the Etsy browser extension (extension/)."""

import logging
from dataclasses import asdict
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.analysis.listing_signals import load_signals_config
from app.api.deps import get_session
from app.api.schemas import ExtHistoryPoint, ExtListingsOut, ExtStatusOut
from app.clock import utc_today, utcnow
from app.connectors.base import ConnectorError
from app.models import Product, ProductSnapshot
from app.pipeline.listing_signals import EtsySignalsClient
from app.services.ext import (
    QuotaState, cached_payloads, empty, from_db, from_payload, parse_ids, shop_stats, store_payloads,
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
