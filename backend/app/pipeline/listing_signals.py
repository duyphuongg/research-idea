"""Etsy Listing Signals job: discover new US apparel listings, track them daily, classify."""

import asyncio
import logging
from collections import Counter
from collections.abc import AsyncIterator, Callable
from datetime import date, datetime, time, timedelta
from typing import Any

import httpx
from sqlalchemy import delete, exists, func, or_, select, update
from sqlalchemy.orm import Session, sessionmaker

from app.analysis.listing_signals import (
    BREAKOUT_STATUSES,
    SignalsConfig,
    classify,
    compute_metrics,
    heating,
    hot_since,
    load_signals_config,
)
from app.analysis.velocity import SnapshotPoint
from app.connectors.base import ConnectorError, NormalizedBatch, NormalizedSignal, ShopInfo
from app.connectors.etsy import BASE_URL, _created_at, _to_product, shop_info_from_payload
from app.connectors.http import RateLimiter, Sleep, request_with_retry
from app.keywords import canonical_keyword
from app.models import (
    ExtTrackedListing,
    ListingSignal,
    Product,
    ProductKeyword,
    ProductSnapshot,
    RejectedShop,
    ScanRun,
    Shop,
)
from app.pipeline.runs import MAX_ERROR_LEN, finish_run, start_run
from app.pipeline.shops import refresh_watched_shops
from app.pipeline.store import persist_batch, upsert_product, upsert_shop
from app.services.shops import shop_metrics

logger = logging.getLogger(__name__)
SOURCE = "etsy_signals"
PAGE_SIZE = 100
BATCH_SIZE = 100
MAX_CONSECUTIVE_FAILED_CHUNKS = 3
MIN_RETURNED_FRACTION = 0.5
MAX_CONSECUTIVE_FAILED_QUERIES = 3
FATAL_STATUSES = {401, 403}
US_SHOP_LOCATION = "United States"
SIGNAL_KEEP = (*BREAKOUT_STATUSES, "graduated")


def _is_deterministic(exc: ConnectorError) -> bool:
    """True when a failure is tied to the request content, so bisecting can isolate it."""
    if exc.status is not None:
        return 400 <= exc.status < 500 and exc.status not in FATAL_STATUSES | {429}
    text = str(exc)
    return text.startswith(("unexpected response shape", "invalid JSON"))


class EtsySignalsClient:
    def __init__(self, api_key: str, *, min_interval: float = 0.2, sleep: Sleep = asyncio.sleep):
        self.api_key = api_key
        self._sleep = sleep
        self._limiter = RateLimiter(min_interval, sleep=sleep)
        self._client: httpx.AsyncClient | None = None
        self.failed_ids: set[str] = set()
        self.remaining_today: int | None = None  # Etsy's x-remaining-today header of the last response

    async def __aenter__(self) -> "EtsySignalsClient":
        self._client = httpx.AsyncClient(
            base_url=BASE_URL, headers={"x-api-key": self.api_key}, timeout=30.0
        )
        return self

    async def __aexit__(self, *exc: Any) -> None:
        if self._client is not None:
            await self._client.aclose()

    async def _get_json(self, path: str, params: dict[str, Any]) -> dict[str, Any]:
        response = await request_with_retry(
            self._client, "GET", path, params=params, limiter=self._limiter, sleep=self._sleep
        )
        remaining = response.headers.get("x-remaining-today")
        if remaining is not None and remaining.isdigit():
            self.remaining_today = int(remaining)
        try:
            data = response.json()
        except ValueError as exc:
            raise ConnectorError(f"invalid JSON from {path}") from exc
        if not isinstance(data, dict) or not isinstance(data.get("results", []), list):
            raise ConnectorError(f"unexpected response shape from {path}")
        return data

    async def search_new(self, query: str, pages: int) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for page in range(pages):
            data = await self._get_json(
                "/listings/active",
                {"keywords": query, "sort_on": "created", "sort_order": "desc",
                 "limit": PAGE_SIZE, "offset": page * PAGE_SIZE},
            )
            batch = data.get("results", [])
            results.extend(batch)
            if len(batch) < PAGE_SIZE:
                break
        return results

    async def search_top(self, query: str, pages: int) -> list[dict[str, Any]]:
        """Etsy's relevance-ranked results from US shops: mostly long-selling listings, used to meet shops."""
        results: list[dict[str, Any]] = []
        for page in range(pages):
            data = await self._get_json(
                "/listings/active",
                {"keywords": query, "sort_on": "score", "shop_location": US_SHOP_LOCATION,
                 "limit": PAGE_SIZE, "offset": page * PAGE_SIZE},
            )
            batch = data.get("results", [])
            results.extend(batch)
            if len(batch) < PAGE_SIZE:
                break
        return results

    async def shop_new(self, shop_id: int) -> list[dict[str, Any]]:
        """A shop's 100 most recently created-or-renewed active listings (one request)."""
        data = await self._get_json(
            f"/shops/{shop_id}/listings/active",
            {"sort_on": "created", "sort_order": "desc", "limit": PAGE_SIZE},
        )
        return data.get("results", [])

    async def get_shop(self, shop_id: int) -> dict[str, Any]:
        """One shop object (same keys as the `shop` embedded in listing payloads)."""
        return await self._get_json(f"/shops/{shop_id}", {})

    async def fetch_listings(self, ids: list[str]) -> list[dict[str, Any]]:
        """Up to BATCH_SIZE listings with Images and Shop, in one request."""
        return await self._fetch_chunk(ids)

    async def find_shop(self, name: str) -> dict[str, Any] | None:
        """The shop whose name matches exactly (case-insensitive); Etsy's shop_name search is fuzzy."""
        data = await self._get_json("/shops", {"shop_name": name})
        for shop in data.get("results", []):
            if str(shop.get("shop_name", "")).lower() == name.lower():
                return shop
        return None

    async def _fetch_chunk(self, chunk: list[str]) -> list[dict[str, Any]]:
        data = await self._get_json(
            "/listings/batch", {"listing_ids": ",".join(chunk), "includes": "Images,Shop"}
        )
        return data.get("results", [])

    async def _fetch_bisecting(
        self, chunk: list[str]
    ) -> AsyncIterator[tuple[list[dict[str, Any]], str | None]]:
        try:
            details = await self._fetch_chunk(chunk)
        except ConnectorError as exc:
            if exc.status in FATAL_STATUSES:
                raise
            if len(chunk) == 1:
                self.failed_ids.update(chunk)
                yield [], f"listing {chunk[0]}: {exc}"
                return
            if not _is_deterministic(exc):
                self.failed_ids.update(chunk)
                yield [], f"batch of {len(chunk)} listings: {exc}"
                return
            mid = len(chunk) // 2
            for half in (chunk[:mid], chunk[mid:]):
                async for result in self._fetch_bisecting(half):
                    yield result
            return
        yield details, None

    async def _fetch_all(self, chunk: list[str]) -> list[tuple[list[dict[str, Any]], str | None]]:
        return [result async for result in self._fetch_bisecting(chunk)]

    async def iter_batches(
        self, ids: list[str], concurrency: int = 1
    ) -> AsyncIterator[tuple[list[dict[str, Any]], str | None]]:
        """Yield (details, error) per fetched piece, in id order.

        `concurrency` chunks are fetched at once. Deterministic failures are bisected down to single ids;
        401/403 raise; other failures mark the whole chunk failed. Stops after repeated fully-failed chunks.
        """
        consecutive = 0
        starts = list(range(0, len(ids), BATCH_SIZE))
        step = max(1, concurrency)
        for w in range(0, len(starts), step):
            window = starts[w : w + step]
            tasks = [asyncio.create_task(self._fetch_all(ids[s : s + BATCH_SIZE])) for s in window]
            try:
                fetched = await asyncio.gather(*tasks)
            except BaseException:
                for task in tasks:  # e.g. a 401/403: don't leave the other requests running
                    task.cancel()
                raise
            for results in fetched:  # every chunk already fetched is used, even if the run then aborts
                succeeded = False
                for details, error in results:
                    if error is None:
                        succeeded = True
                    yield details, error
                consecutive = 0 if succeeded else consecutive + 1
            if consecutive >= MAX_CONSECUTIVE_FAILED_CHUNKS:
                self.failed_ids.update(ids[window[-1] + BATCH_SIZE :])
                yield [], f"aborted after {consecutive} consecutive failed batches"
                return


def trim_images(listing: dict[str, Any]) -> dict[str, Any]:
    """Keep only the first image (all _to_product needs) to bound memory."""
    images = listing.get("images")
    if isinstance(images, list):
        listing["images"] = images[:1]
    return listing


def tracked_listing_ids(session: Session, today: date, config: SignalsConfig) -> set[str]:
    cutoff = today - timedelta(days=config.track_days)
    cutoff_dt = datetime.combine(cutoff, time.min)
    hot_cutoff_dt = datetime.combine(today - timedelta(days=config.hot_track_days), time.min)
    rows = session.scalars(
        select(Product.external_id)
        .join(ListingSignal, ListingSignal.product_id == Product.id)
        .where(
            Product.source == "etsy",
            ListingSignal.status != "gone",
            or_(
                Product.listed_at >= cutoff_dt,
                (Product.listed_at.is_(None)) & (ListingSignal.discovered_on >= cutoff),
                # A design still selling at two months keeps selling: stopping at track_days froze its numbers
                ListingSignal.status.in_(SIGNAL_KEEP) & (Product.listed_at >= hot_cutoff_dt),
            ),
            # Cold listings (older than cold_after_days and saved less than cold_min_saves_per_day per day of age)
            # are no longer refreshed: on 2026-12-03 that was 94% of listings over a week old, and none of them
            # was a signal. Their history stays; they simply stop costing Etsy requests and tracking slots.
            or_(
                ListingSignal.status.in_(SIGNAL_KEEP),
                ListingSignal.age_days.is_(None),
                ListingSignal.age_days <= config.cold_after_days,
                func.coalesce(ListingSignal.saves, 0) >= config.cold_min_saves_per_day * ListingSignal.age_days,
            ),
        )
    )
    # Listings tracked from the browser extension are refreshed whatever their age or warmth.
    extension = session.scalars(
        select(Product.external_id)
        .join(ExtTrackedListing, ExtTrackedListing.product_id == Product.id)
        .join(ListingSignal, ListingSignal.product_id == Product.id)
        .where(Product.source == "etsy", ListingSignal.status != "gone")
    )
    return set(rows) | set(extension)


STALE_BIG_SHOP_MIN_SOLD = 10000  # big shops whose data went stale are read too, so they get refreshed
STALE_BIG_SHOP_SHARE = 0.2  # … taking at most this share of the shop budget


def discovery_shops(session: Session, top: int, every_scan: int = 0, parity: int = 0) -> list[tuple[int, str]]:
    """Shops whose new listings to read: watched ones, the best sellers of the last 7 days, and big stale shops.

    With `every_scan` > 0 only that many best sellers are read on every scan; the rest of the `top` are read on
    alternate scans (shops whose id parity matches `parity`), so twice as many shops fit the same Etsy quota.
    """
    if top <= 0:
        return []
    metrics = shop_metrics(session)
    watched = [m for m in metrics if m.shop.watched_at is not None]
    selling = sorted((m for m in metrics if m.sales_7d is not None and m.sales_7d.value > 0),
                     key=lambda m: (-m.sales_7d.value / max(m.sales_7d.days, 1), m.shop.id))
    stale = sorted((m for m in metrics if m.sales_7d is None and (m.sold_count or 0) >= STALE_BIG_SHOP_MIN_SOLD),
                   key=lambda m: (-(m.sold_count or 0), m.shop.id))[: int(top * STALE_BIG_SHOP_SHARE)]
    limit = top + len(watched)
    out: dict[int, str] = {m.shop.id: m.shop.name for m in watched}
    if every_scan <= 0:
        for m in stale + selling:
            if len(out) >= limit:
                break
            out.setdefault(m.shop.id, m.shop.name)
        return list(out.items())
    for m in selling[:every_scan]:
        out.setdefault(m.shop.id, m.shop.name)
    tail: dict[int, str] = {}
    for m in stale + selling[every_scan:]:
        if len(out) + len(tail) >= limit:
            break
        if m.shop.id not in out:
            tail.setdefault(m.shop.id, m.shop.name)
    out.update((sid, name) for sid, name in tail.items() if sid % 2 == parity % 2)
    return list(out.items())


async def find_new_shops(
    client: EtsySignalsClient, config: SignalsConfig, skip: set[int]
) -> tuple[list[ShopInfo], list[int], list[str]]:
    """US shops never seen before, met through Etsy's relevance-ranked search of the configured queries.

    The newest-first searches only meet shops that happen to list during a scan, so big shops that list rarely
    stayed unknown. Each new shop costs one shop request. `skip` holds known shops and recently rejected ones;
    returns the US shops, the ids of shops that are not US shops (to remember), and errors.
    """
    errors: list[str] = []
    if config.new_shop_search_pages <= 0 or config.new_shops_per_scan <= 0:
        return [], [], errors
    candidates: dict[int, None] = {}
    for query in dict.fromkeys(config.queries):
        if len(candidates) >= config.new_shops_per_scan:
            break
        try:
            found = await client.search_top(query, config.new_shop_search_pages)
        except ConnectorError as exc:
            if exc.status in FATAL_STATUSES:
                raise
            errors.append(f"new shops, {query}: {exc}")
            continue
        for item in found:
            sid = item.get("shop_id")
            if isinstance(sid, int) and sid not in skip and len(candidates) < config.new_shops_per_scan:
                candidates.setdefault(sid)
    infos: list[ShopInfo] = []
    rejected: list[int] = []
    for sid in candidates:
        if client.remaining_today is not None and client.remaining_today < config.quota_reserve:
            errors.append(f"new shops stopped: {client.remaining_today} Etsy requests left today")
            break
        try:
            info = shop_info_from_payload(await client.get_shop(sid))
        except ConnectorError as exc:
            if exc.status in FATAL_STATUSES:
                raise
            errors.append(f"new shop {sid}: {exc}")
            continue
        if info is not None:
            infos.append(info)
        else:
            rejected.append(sid)
    return infos, rejected, errors


def gone_listing_ids(session: Session) -> set[str]:
    return set(
        session.scalars(
            select(Product.external_id)
            .join(ListingSignal, ListingSignal.product_id == Product.id)
            .where(Product.source == "etsy", ListingSignal.status == "gone")
        )
    )


async def collect_listings(
    client: EtsySignalsClient,
    config: SignalsConfig,
    seeds: list[str],
    tracked: set[str],
    today: date,
    skip: set[str] | frozenset[str] = frozenset(),
    shops: list[tuple[int, str]] = (),
) -> tuple[list[str], dict[str, str], list[str]]:
    """New listings from keyword searches, then from the given shops (id, name) — searches alone only see the
    last few minutes of new listings per query, while most rising listings come from shops we already know."""
    errors: list[str] = []
    queries = list(config.queries) + [f"{seed} {config.seed_query_suffix}" for seed in seeds]
    oldest = datetime.combine(today - timedelta(days=config.max_age_days), time.min)
    discovery: dict[str, str] = {}
    failed_in_a_row = 0
    for query in dict.fromkeys(queries):
        try:
            found = await client.search_new(query, config.pages_per_query)
        except ConnectorError as exc:
            if exc.status in FATAL_STATUSES:
                raise
            errors.append(f"{query}: {exc}")
            failed_in_a_row += 1
            if failed_in_a_row >= MAX_CONSECUTIVE_FAILED_QUERIES:
                errors.append(
                    f"search aborted after {MAX_CONSECUTIVE_FAILED_QUERIES} consecutive failed queries"
                )
                break
            continue
        failed_in_a_row = 0
        for item in found:
            if item.get("listing_id") is None:
                continue
            lid = str(item["listing_id"])
            if lid in tracked or lid in discovery or lid in skip:
                continue
            created = _created_at(item)
            if created is None or created < oldest:
                continue
            discovery[lid] = query
    await _collect_from_shops(client, config, shops, tracked, skip, oldest, discovery, errors)
    capacity = max(0, config.max_tracked - len(tracked))
    discovery = dict(list(discovery.items())[:capacity])
    ids = sorted(tracked) + list(discovery)
    return ids, discovery, errors


async def _collect_from_shops(
    client: EtsySignalsClient,
    config: SignalsConfig,
    shops: list[tuple[int, str]],
    tracked: set[str],
    skip: set[str] | frozenset[str],
    oldest: datetime,
    discovery: dict[str, str],
    errors: list[str],
) -> None:
    """Up to shop_discovery_per_shop listings originally created since `oldest`, per shop, newest first.

    Stops before Etsy's daily quota drops under quota_reserve, so later jobs and tomorrow's first scan still run.
    """
    failed_in_a_row = 0
    step = max(1, config.concurrency)
    for start in range(0, len(shops), step):
        if client.remaining_today is not None and client.remaining_today < config.quota_reserve:
            errors.append(f"shop discovery stopped: {client.remaining_today} Etsy requests left today")
            return
        window = shops[start : start + step]
        # a few shops at a time; results are handled in list order, so discovery stays deterministic
        results = await asyncio.gather(*(client.shop_new(shop_id) for shop_id, _ in window), return_exceptions=True)
        last_error: BaseException | None = None
        for (_, name), found in zip(window, results):
            if isinstance(found, BaseException):
                if not isinstance(found, ConnectorError) or found.status in FATAL_STATUSES:
                    raise found
                failed_in_a_row += 1
                last_error = found
                continue
            failed_in_a_row = 0
            fresh = []
            for item in found:
                created = _created_at(item)
                lid = str(item.get("listing_id") or "")
                if not lid or lid in tracked or lid in discovery or lid in skip or created is None or created < oldest:
                    continue
                fresh.append((created, lid))
            for _, lid in sorted(fresh, reverse=True)[: config.shop_discovery_per_shop]:
                discovery[lid] = f"shop: {name}"
        if failed_in_a_row >= MAX_CONSECUTIVE_FAILED_QUERIES:  # checked per window: its good results are kept
            errors.append(f"shop discovery aborted after {failed_in_a_row} consecutive failures: {last_error}")
            return


def persist_listings(
    session: Session,
    details: list[dict[str, Any]],
    discovery: dict[str, str],
    today: date,
    config: SignalsConfig,
    tracked: set[str] | frozenset[str] = frozenset(),
) -> tuple[int, int, int]:
    discovered = refreshed = 0
    gone_ids: set[str] = set()
    for listing in details:
        if listing.get("listing_id") is None:
            continue
        item = _to_product(listing, None, 0)
        if item is None:
            # only a complete record that fails the US/USD/apparel filter is genuinely gone
            if (
                str(listing["listing_id"]) in tracked
                and isinstance(listing.get("shop"), dict)
                and isinstance(listing.get("price"), dict)
            ):
                gone_ids.add(str(listing["listing_id"]))
            continue
        product = upsert_product(session, item, today)
        signal = session.get(ListingSignal, product.id)
        is_new = signal is None
        if is_new:
            if item.external_id not in discovery:
                continue  # untracked and not newly discovered
            signal = ListingSignal(
                product_id=product.id,
                discovered_on=today,
                discovery_query=discovery[item.external_id][:200],
            )
            session.add(signal)
        points = [
            SnapshotPoint(s.date, s.reviews, s.favorites, s.views)
            for s in session.scalars(
                select(ProductSnapshot).where(ProductSnapshot.product_id == product.id)
            )
        ]
        metrics = compute_metrics(
            points,
            product.listed_at.date() if product.listed_at else None,
            today,
            min_dsr_views=config.thresholds.dsr_min_delta_views,
            momentum_cfg=config.momentum,
        )
        signal.status = classify(metrics, config.thresholds)
        signal.hot_since = hot_since(signal.hot_since, signal.status, today)
        signal.heating = heating([(pt.date, pt.favorites) for pt in points if pt.favorites is not None])
        signal.age_days = metrics.age_days
        signal.views = metrics.views
        signal.saves = metrics.saves
        signal.delta_views = metrics.delta_views
        signal.delta_saves = metrics.delta_saves
        signal.dsr = metrics.dsr
        signal.momentum = metrics.momentum
        signal.top_share = metrics.top_share
        signal.updated_on = today
        if is_new:
            discovered += 1
        else:
            refreshed += 1
    session.flush()
    return discovered, refreshed, mark_gone(session, gone_ids, today)


def mark_gone(session: Session, external_ids: set[str], today: date) -> int:
    if not external_ids:
        return 0
    result = session.execute(
        update(ListingSignal)
        .where(
            ListingSignal.product_id.in_(
                select(Product.id).where(
                    Product.source == "etsy", Product.external_id.in_(external_ids)
                )
            )
        )
        .values(status="gone", updated_on=today)
    )
    session.flush()
    return result.rowcount


def prune_tracked_snapshots(session: Session, today: date, config: SignalsConfig) -> int:
    """Drop old snapshots of tracked-only products (listing signal, no keyword link)."""
    cutoff = today - timedelta(days=config.track_days + 7)
    result = session.execute(
        delete(ProductSnapshot).where(
            ProductSnapshot.date < cutoff,
            ProductSnapshot.product_id.in_(
                select(ListingSignal.product_id).where(
                    ~exists().where(ProductKeyword.product_id == ListingSignal.product_id),
                    ~exists().where(ExtTrackedListing.product_id == ListingSignal.product_id),
                )
            ),
        )
    )
    return result.rowcount


def tag_signals(session: Session, config: SignalsConfig, today: date) -> NormalizedBatch:
    """Tags carried by today's breakout listings (counted once per listing) -> trend signals."""
    rows = session.scalars(
        select(Product.tags)
        .join(ListingSignal, ListingSignal.product_id == Product.id)
        .where(ListingSignal.status.in_(BREAKOUT_STATUSES), ListingSignal.updated_on == today)
    )
    counts: Counter[str] = Counter()
    for tags in rows:
        counts.update({c for c in (canonical_keyword(t) for t in (tags or [])) if c})
    ranked = sorted(
        ((tag, n) for tag, n in counts.items() if n >= config.min_tag_listings),
        key=lambda kv: (-kv[1], kv[0]),
    )[: config.max_tags]
    return NormalizedBatch(
        signals=[
            NormalizedSignal(
                keyword=tag,
                source=SOURCE,
                metric="breakout_tag_count",
                value=float(n),
                date=today,
                origin="discovered",
            )
            for tag, n in ranked
        ]
    )


async def run_listing_signals(
    session_factory: sessionmaker[Session],
    api_key: str,
    keywords: list[str],
    today: date,
    *,
    config: SignalsConfig | None = None,
    client_factory: Callable[[str], EtsySignalsClient] = EtsySignalsClient,
) -> int:
    config = config or load_signals_config()
    run_id = start_run(session_factory, SOURCE)
    status, records, error = "ok", 0, None
    try:
        with session_factory() as session:
            tracked = tracked_listing_ids(session, today, config)
            skip = gone_listing_ids(session)
            parity = session.scalar(select(func.count()).select_from(ScanRun).where(ScanRun.source == SOURCE)) or 0
            shops = discovery_shops(session, config.shop_discovery_top, config.shop_discovery_every_scan, parity)
            retry_after = today - timedelta(days=config.new_shop_retry_days)
            skip_shops = set(session.scalars(select(Shop.id))) | set(
                session.scalars(select(RejectedShop.id).where(RejectedShop.checked_on > retry_after))
            )
        records = gone_total = 0
        got_details = False
        seen: set[str] = set()
        async with client_factory(api_key) as client:
            new_shops, rejected_shops, shop_errors = await find_new_shops(client, config, skip_shops)
            if new_shops or rejected_shops:
                with session_factory() as session:
                    for info in new_shops:
                        upsert_shop(session, info, today)
                    for sid in rejected_shops:
                        session.merge(RejectedShop(id=sid, checked_on=today))
                    session.commit()
                logger.info("Listing signals: %d new shops found, %d not US", len(new_shops), len(rejected_shops))
            shops = [(info.shop_id, info.name) for info in new_shops] + shops
            ids, discovery, errors = await collect_listings(
                client, config, keywords, tracked, today, skip, shops
            )
            errors = shop_errors + errors
            async for details, chunk_error in client.iter_batches(ids, config.concurrency):
                if chunk_error:
                    errors.append(chunk_error)
                if not details:
                    continue
                got_details = True
                for listing in details:
                    trim_images(listing)
                    if listing.get("listing_id") is not None:
                        seen.add(str(listing["listing_id"]))
                with session_factory() as session:
                    discovered, refreshed, chunk_gone = persist_listings(
                        session, details, discovery, today, config, tracked
                    )
                    session.commit()
                records += discovered + refreshed
                gone_total += chunk_gone
                del details
            failed_ids = set(client.failed_ids)
            await refresh_watched_shops(session_factory, client, today)
        returned = len(tracked & seen)
        degraded = bool(tracked) and returned < len(tracked) * MIN_RETURNED_FRACTION
        skip_absent = bool(failed_ids) or degraded
        if skip_absent:
            logger.warning(
                "Listing signals: skipping absent-id gone marking (failed ids: %d, returned %d/%d tracked)",
                len(failed_ids), returned, len(tracked),
            )
        missing = set() if skip_absent else tracked - seen
        with session_factory() as session:
            gone_total += mark_gone(session, missing, today)
            batch = tag_signals(session, config, today)
            persist_batch(session, batch, today)
            prune_tracked_snapshots(session, today, config)
            session.commit()
        records += len(batch.signals)
        logger.info("Listing signals: %d tracked listings marked gone", gone_total)
        if errors:
            status = "partial" if got_details else "failed"
            error = "\n".join(errors)[:MAX_ERROR_LEN]
    except Exception as exc:
        logger.exception("Listing signals job failed")
        status, error = "failed", f"{type(exc).__name__}: {exc}"[:MAX_ERROR_LEN]
    finish_run(session_factory, run_id, SOURCE, status, records, error)
    return run_id
