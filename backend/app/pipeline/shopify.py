"""Đối thủ Shopify: read competitors' public Shopify catalogues (products.json) and record new products."""

import logging
from collections.abc import Callable
from datetime import date
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.analysis.shopify import ShopifyConfig, load_shopify_config, normalize_domain, parse_product
from app.connectors.base import ConnectorError
from app.connectors.http import RateLimiter, request_with_retry
from app.db import utcnow
from app.models import ShopifyProduct, ShopifyStore
from app.pipeline.runs import MAX_ERROR_LEN, finish_run, start_run

logger = logging.getLogger(__name__)
SOURCE = "shopify"
PAGE_SIZE = 250
USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) POD-Trend-Radar"

__all__ = ["SOURCE", "ShopifyClient", "load_shopify_config", "normalize_domain", "run_shopify", "store_catalogue"]


class ShopifyClient:
    def __init__(self, cfg: ShopifyConfig, *, client: httpx.AsyncClient | None = None):
        self.cfg = cfg
        self._client = client
        self._own = client is None
        self._limiter = RateLimiter(cfg.request_interval)

    async def __aenter__(self) -> "ShopifyClient":
        if self._client is None:
            self._client = httpx.AsyncClient(
                timeout=30.0, follow_redirects=True, headers={"User-Agent": USER_AGENT}
            )
        return self

    async def __aexit__(self, *exc: Any) -> None:
        if self._own and self._client is not None:
            await self._client.aclose()

    async def _json(self, url: str, params: dict[str, Any] | None = None) -> Any:
        resp = await request_with_retry(self._client, "GET", url, params=params, limiter=self._limiter, retries=2)
        try:
            return resp.json()
        except ValueError as exc:
            raise ConnectorError(f"{url}: not JSON (not a Shopify store?)") from exc

    async def store_name(self, domain: str) -> str:
        """Shopify's /meta.json carries the shop name; fall back to the domain."""
        try:
            data = await self._json(f"https://{domain}/meta.json")
            name = data.get("name") if isinstance(data, dict) else None
            return str(name)[:200] if name else domain
        except ConnectorError:
            return domain

    async def catalogue(self, domain: str, max_pages: int | None = None) -> list[dict[str, Any]]:
        """Raw products, up to max_pages × 250. Raises ConnectorError when the feed is missing or malformed."""
        out: list[dict[str, Any]] = []
        for page in range(1, (max_pages or self.cfg.max_pages) + 1):
            data = await self._json(f"https://{domain}/products.json", {"limit": PAGE_SIZE, "page": page})
            if not isinstance(data, dict) or not isinstance(data.get("products"), list):
                raise ConnectorError(f"{domain}: no products.json feed (not a Shopify store?)")
            batch = data["products"]
            out.extend(batch)
            if len(batch) < PAGE_SIZE:
                break
        return out


def store_catalogue(session: Session, store: ShopifyStore, raws: list[dict[str, Any]], today: date) -> int:
    """Upsert the store's products; returns how many were first seen in this call (0 on the baseline run)."""
    known = {
        p.product_id: p
        for p in session.scalars(select(ShopifyProduct).where(ShopifyProduct.store_domain == store.domain))
    }
    new = 0
    for raw in raws:
        item = parse_product(raw, store.domain)
        if item is None:
            continue
        row = known.get(item["product_id"])
        if row is None:
            row = ShopifyProduct(
                store_domain=store.domain, first_seen_on=today, is_new=store.baseline_done, **item
            )
            session.add(row)
            known[item["product_id"]] = row
            new += int(store.baseline_done)
        else:
            for key, value in item.items():
                setattr(row, key, value)
    store.product_count = len(known)
    store.baseline_done = True
    store.last_checked_at = utcnow()
    store.last_status = "ok"
    store.last_error = None
    session.flush()
    return new


async def run_shopify(
    session_factory: sessionmaker[Session],
    today: date,
    *,
    config: ShopifyConfig | None = None,
    client_factory: Callable[[ShopifyConfig], ShopifyClient] = ShopifyClient,
) -> int:
    """Refresh every tracked store. One failing store does not stop the others."""
    cfg = config or load_shopify_config()
    with session_factory() as session:
        domains = list(session.scalars(select(ShopifyStore.domain).order_by(ShopifyStore.domain)))
    run_id = start_run(session_factory, SOURCE)
    if not domains:
        finish_run(session_factory, run_id, SOURCE, "ok", 0, None)
        return run_id
    errors: list[str] = []
    stored = 0
    async with client_factory(cfg) as client:
        for domain in domains:
            try:
                raws = await client.catalogue(domain)
                with session_factory() as session:
                    store = session.get(ShopifyStore, domain)
                    if store is None:  # removed while the scan ran
                        continue
                    store_catalogue(session, store, raws, today)
                    session.commit()
                stored += len(raws)
            except Exception as exc:  # one store must not stop the others
                logger.warning("Shopify: %s failed: %s", domain, exc)
                errors.append(f"{domain}: {exc}")
                with session_factory() as session:
                    store = session.get(ShopifyStore, domain)
                    if store is not None:
                        store.last_checked_at = utcnow()
                        store.last_status = "failed"
                        store.last_error = str(exc)[:500]
                        session.commit()
    status = "ok" if not errors else ("partial" if len(errors) < len(domains) else "failed")
    finish_run(session_factory, run_id, SOURCE, status, stored, "\n".join(errors)[:MAX_ERROR_LEN] or None)
    return run_id
