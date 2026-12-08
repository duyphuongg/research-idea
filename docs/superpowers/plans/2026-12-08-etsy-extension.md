# Etsy Browser Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chrome extension shows the Radar's Etsy numbers on etsy.com: a stats bar on every listing card, a side panel with history on listing and shop pages, condition highlights, and one-click tracking. It is served by a new `/api/ext` API in this repo's backend.

**Architecture:**
- **Backend:** a new router `app/api/ext.py` sits on a service `app/services/ext.py`. The service answers from the DB first, then from a 6-hour cache table, then live from Etsy. Live calls go through the existing `EtsySignalsClient` and stop when the daily quota runs low.
- **Tracking:** an extension-tracked listing gets a `ListingSignal` row plus an `ext_tracked_listings` row, so the 08:00 / 20:00 scans refresh it.
- **Extension:** lives in `extension/` (WXT + React + TS, MV3). A content script decorates the page inside Shadow DOM roots. A background service worker owns every network call, the Basic auth header and a `chrome.storage.local` cache.

**Tech Stack:**
- Backend: FastAPI, SQLAlchemy 2, Alembic, pytest + respx.
- Extension: WXT 0.21, `@wxt-dev/module-react` 1.2, React 19.2, TypeScript 5, recharts 3, jszip 3.10, Vitest 5 + happy-dom.

Spec: `docs/superpowers/specs/2026-12-08-etsy-extension-design.md`.

## Global Constraints

- Missing values are `null` in the API and show as `—` in the UI, never 0.
- Estimates carry a Vietnamese "ước tính" label.
- All extension UI text is Vietnamese. Code, comments and docs are English.
- Live Etsy lookups are never written to `products` / snapshots unless the listing is tracked.
- Skip live Etsy calls when the last seen `x-remaining-today` is below `quota_reserve` (800, `config/listing_signals.yaml`).
- Tracking applies the existing US shop + USD + apparel rules (`_to_product`, `shop_info_from_payload`). A listing or shop outside them gets 422 with the message `Ngoài phạm vi Radar (áo POD, shop Mỹ, giá USD) nên không theo dõi được.`
- Cache TTL: 6 hours, in both the backend and the extension.
- At most 100 listing ids per request.
- **Do not touch the live app:**
  - never write to `backend/data/radar.db`;
  - never run `alembic upgrade` on it;
  - never run `npm run build` / `next build` in `frontend/`.
- The `extension/` folder is independent and does not touch `frontend/`.
- Commit locally after each task. Push to `main` (which auto-deploys to the VPS) only when the user asks.
- Backend test command: `cd backend && uv run pytest -q`. Extension: `cd extension && npm test && npx tsc --noEmit`.

---

## File structure

**Backend (modify/create):**
| File | Responsibility |
| --- | --- |
| `backend/app/models.py` | + `ExtTrackedListing`, `ExtListingCache` |
| `backend/alembic/versions/c1e3a5b7d902_ext_tables.py` | migration for the two tables |
| `backend/app/pipeline/listing_signals.py` | + `EtsySignalsClient.fetch_listings`, `.find_shop`; `tracked_listing_ids` and `prune_tracked_snapshots` include extension-tracked ids |
| `backend/app/services/ext.py` | stats from DB / cache / live payloads, quota state, cache store, tracking |
| `backend/app/api/schemas.py` | + `Ext*` response models |
| `backend/app/api/ext.py` | `/api/ext/*` routes |
| `backend/app/main.py` | register router, `app.state.etsy_quota` |
| `backend/tests/test_ext_service.py`, `backend/tests/test_api_ext.py` | tests |

**Extension (all new, under `extension/`):**
| File | Responsibility |
| --- | --- |
| `package.json`, `wxt.config.ts`, `tsconfig.json`, `vitest.config.ts`, `.gitignore` | tooling |
| `lib/types.ts` | shared types |
| `lib/format.ts` | number / time formatting |
| `lib/highlight.ts` | highlight rule evaluation + defaults |
| `lib/settings.ts` | settings in `chrome.storage.local` |
| `lib/etsy-dom.ts` | every Etsy DOM selector |
| `lib/batcher.ts` | id batching (300 ms, ≤100) |
| `lib/cache.ts` | TTL cache over a key-value store |
| `lib/api.ts` | typed Radar API client |
| `lib/messages.ts` | content ↔ background message types |
| `lib/handler.ts` | background request handler (testable) |
| `entrypoints/background.ts` | wires the handler to `runtime.onMessage` |
| `entrypoints/etsy.content/*` | content script, store, stats bar, panel, CSS |
| `entrypoints/popup/*`, `entrypoints/options/*` | popup and options pages |
| `tests/*.test.ts`, `tests/fixtures/*.html` | Vitest tests and captured Etsy HTML |

---

### Task 1: Tables and migration

**Files:**
- Modify: `backend/app/models.py` (append after `ListingSignal`)
- Create: `backend/alembic/versions/c1e3a5b7d902_ext_tables.py`
- Test: `backend/tests/test_migrations.py` (existing test covers it)

**Interfaces:**
- Produces:
  - `ExtTrackedListing(product_id: int PK→products.id, added_at: datetime)`
  - `ExtListingCache(listing_id: str PK, payload: dict | None, fetched_at: datetime)`

- [ ] **Step 1: Add the models** to `backend/app/models.py` directly after `class ListingSignal`:

```python
class ExtTrackedListing(Base):
    """A listing the browser extension asked the scans to refresh daily (it also has a ListingSignal row)."""

    __tablename__ = "ext_tracked_listings"

    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), primary_key=True)
    added_at: Mapped[datetime] = mapped_column(DateTime)


class ExtListingCache(Base):
    """Raw Etsy listing JSON fetched live for the extension; payload None = Etsy did not return the id."""

    __tablename__ = "ext_listing_cache"

    listing_id: Mapped[str] = mapped_column(String(30), primary_key=True)
    payload: Mapped[Any] = mapped_column(JSON, nullable=True)
    fetched_at: Mapped[datetime] = mapped_column(DateTime, index=True)
```

- [ ] **Step 2: Run the migration test to see it fail**

Run: `cd backend && uv run pytest tests/test_migrations.py::test_migrations_create_every_model_table -q`
Expected: FAIL (`ext_tracked_listings`, `ext_listing_cache` missing after `upgrade head`).

- [ ] **Step 3: Write the migration** `backend/alembic/versions/c1e3a5b7d902_ext_tables.py`:

```python
"""browser extension: tracked listings and live-lookup cache

Revision ID: c1e3a5b7d902
Revises: b8d0f2c4e659
Create Date: 2026-12-08 12:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'c1e3a5b7d902'
down_revision: Union[str, Sequence[str], None] = 'b8d0f2c4e659'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'ext_tracked_listings',
        sa.Column('product_id', sa.Integer(), sa.ForeignKey('products.id'), primary_key=True),
        sa.Column('added_at', sa.DateTime(), nullable=False),
    )
    op.create_table(
        'ext_listing_cache',
        sa.Column('listing_id', sa.String(length=30), primary_key=True),
        sa.Column('payload', sa.JSON(), nullable=True),
        sa.Column('fetched_at', sa.DateTime(), nullable=False),
    )
    op.create_index('ix_ext_listing_cache_fetched_at', 'ext_listing_cache', ['fetched_at'])


def downgrade() -> None:
    op.drop_index('ix_ext_listing_cache_fetched_at', table_name='ext_listing_cache')
    op.drop_table('ext_listing_cache')
    op.drop_table('ext_tracked_listings')
```

- [ ] **Step 4: Run tests**

Run: `cd backend && uv run pytest tests/test_migrations.py -q && .venv/bin/alembic heads`
Expected: PASS; heads prints `c1e3a5b7d902 (head)`.

- [ ] **Step 5: Commit**

```bash
git add backend/app/models.py backend/alembic/versions/c1e3a5b7d902_ext_tables.py
git commit -m "feat(ext): tables for extension-tracked listings and the live lookup cache"
```

---

### Task 2: Etsy client additions and tracking in the scans

**Files:**
- Modify: `backend/app/pipeline/listing_signals.py` (class `EtsySignalsClient`, `tracked_listing_ids`, `prune_tracked_snapshots`)
- Test: `backend/tests/test_ext_service.py` (create)

**Interfaces:**
- Consumes: `ExtTrackedListing` (Task 1).
- Produces:
  - `EtsySignalsClient.fetch_listings(ids: list[str]) -> list[dict]` (≤100 ids, includes Images,Shop)
  - `EtsySignalsClient.find_shop(name: str) -> dict | None`
  - `tracked_listing_ids()` now also returns the external ids of extension-tracked, non-gone listings, whatever their age.

- [ ] **Step 1: Write the failing tests** in `backend/tests/test_ext_service.py`:

```python
from datetime import date, datetime, timedelta

import httpx
import respx

from app.analysis.listing_signals import SignalsConfig
from app.models import ExtTrackedListing, ListingSignal, ProductSnapshot
from app.pipeline.listing_signals import EtsySignalsClient, prune_tracked_snapshots, tracked_listing_ids
from app.pipeline.store import upsert_product
from tests.fakes import make_product

TODAY = date(2026, 12, 8)
API = "https://openapi.etsy.com/v3/application"


async def no_sleep(_):
    return None


def track(session, external_id, listed_at, status="calibrating"):
    product = upsert_product(session, make_product(source="etsy", external_id=external_id, listed_at=listed_at,
                                                   keyword=None), TODAY)
    session.add(ListingSignal(product_id=product.id, discovered_on=TODAY, discovery_query="extension",
                              status=status))
    session.add(ExtTrackedListing(product_id=product.id, added_at=datetime(2026, 12, 8)))
    session.commit()
    return product


def test_extension_tracked_listing_is_refreshed_whatever_its_age(session):
    track(session, "900", listed_at=datetime(2024, 1, 1))  # far older than track_days
    assert "900" in tracked_listing_ids(session, TODAY, SignalsConfig())


def test_gone_extension_tracked_listing_is_not_requested(session):
    track(session, "901", listed_at=datetime(2024, 1, 1), status="gone")
    assert "901" not in tracked_listing_ids(session, TODAY, SignalsConfig())


def test_prune_keeps_extension_tracked_history(session):
    product = track(session, "902", listed_at=datetime(2024, 1, 1))
    old = TODAY - timedelta(days=200)
    session.add(ProductSnapshot(product_id=product.id, date=old, views=5))
    session.commit()
    prune_tracked_snapshots(session, TODAY, SignalsConfig())
    session.commit()
    assert session.get(ProductSnapshot, (product.id, old)) is not None


async def test_fetch_listings_and_find_shop():
    with respx.mock:
        batch = respx.get(url__startswith=f"{API}/listings/batch").mock(
            return_value=httpx.Response(200, json={"count": 1, "results": [{"listing_id": 1}]},
                                        headers={"x-remaining-today": "4321"}))
        respx.get(url__startswith=f"{API}/shops?").mock(return_value=httpx.Response(200, json={
            "count": 2, "results": [{"shop_id": 7, "shop_name": "FlaireAuraX"}, {"shop_id": 8, "shop_name": "FlaireAura"}]}))
        async with EtsySignalsClient("k", min_interval=0, sleep=no_sleep) as client:
            assert await client.fetch_listings(["1"]) == [{"listing_id": 1}]
            assert client.remaining_today == 4321
            assert (await client.find_shop("flaireaura"))["shop_id"] == 8
        assert batch.calls.last.request.url.params["includes"] == "Images,Shop"


async def test_find_shop_without_exact_match_is_none():
    with respx.mock:
        respx.get(url__startswith=f"{API}/shops?").mock(return_value=httpx.Response(200, json={
            "count": 1, "results": [{"shop_id": 7, "shop_name": "FlaireAuraX"}]}))
        async with EtsySignalsClient("k", min_interval=0, sleep=no_sleep) as client:
            assert await client.find_shop("FlaireAura") is None
```

- [ ] **Step 2: Run to verify failure**

Run: `cd backend && uv run pytest tests/test_ext_service.py -q`
Expected: FAIL (`AttributeError: ... fetch_listings`, the age test fails, and the prune test fails).

- [ ] **Step 3: Implement.** In `backend/app/pipeline/listing_signals.py`:

Import: change `from app.models import ListingSignal, Product, ProductKeyword, ProductSnapshot` to
```python
from app.models import ExtTrackedListing, ListingSignal, Product, ProductKeyword, ProductSnapshot
```

Add to `EtsySignalsClient` after `get_shop`:
```python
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
```

At the end of `tracked_listing_ids`, replace `return set(rows)` with:
```python
    # Listings tracked from the browser extension are refreshed whatever their age or warmth.
    extension = session.scalars(
        select(Product.external_id)
        .join(ExtTrackedListing, ExtTrackedListing.product_id == Product.id)
        .join(ListingSignal, ListingSignal.product_id == Product.id)
        .where(Product.source == "etsy", ListingSignal.status != "gone")
    )
    return set(rows) | set(extension)
```

In `prune_tracked_snapshots`, change the inner select to also skip extension-tracked products:
```python
            ProductSnapshot.product_id.in_(
                select(ListingSignal.product_id).where(
                    ~exists().where(ProductKeyword.product_id == ListingSignal.product_id),
                    ~exists().where(ExtTrackedListing.product_id == ListingSignal.product_id),
                )
            ),
```


- [ ] **Step 4: Run tests**

Run: `cd backend && uv run pytest tests/test_ext_service.py tests/test_listing_signals_job.py -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/pipeline/listing_signals.py backend/tests/test_ext_service.py
git commit -m "feat(ext): scans refresh extension-tracked listings; client fetch_listings/find_shop"
```

---

### Task 3: Stats service (DB, cache, live payloads)

**Files:**
- Create: `backend/app/services/ext.py`
- Test: `backend/tests/test_ext_service.py` (append)

**Interfaces:**
- Consumes: `window_delta`, `shop_metrics` (`app/services/shops.py`); `_created_at`, `_tags` (`app/connectors/etsy.py`); `trim_images` (`app/pipeline/listing_signals.py`); Task 1 models.
- Produces (all in `app.services.ext`):
  - `CACHE_TTL = timedelta(hours=6)`, `MAX_IDS = 100`
  - `@dataclass ShopStats(id: int | None, name: str | None, sold_count: int | None, sold_per_day_7d: float | None, tracked: bool)`
  - `@dataclass ListingStats(listing_id: str, title: str | None, price: float | None, currency: str | None, views: int | None, favorites: int | None, age_days: int | None, views_per_day: float | None, d1_views: int | None, d7_views: int | None, d1_favorites: int | None, d7_favorites: int | None, tags: list[str], shop: ShopStats | None, tracked: bool, source: str | None, updated_at: datetime | None)`
  - `@dataclass QuotaState(remaining_today: int | None = None)` with `.low(reserve: int) -> bool`
  - `parse_ids(raw: str) -> list[str]` (raises `ValueError` when more than MAX_IDS)
  - `shop_stats(session, shop_ids: list[int]) -> dict[int, ShopStats]`
  - `from_db(session, ids: list[str], today: date) -> dict[str, ListingStats]`
  - `from_payload(listing: dict, today: date, shops: dict[int, ShopStats], source: str, fetched_at: datetime) -> ListingStats`
  - `cached_payloads(session, ids: list[str], now: datetime) -> dict[str, tuple[dict | None, datetime]]`
  - `store_payloads(session, payloads: dict[str, dict | None], now: datetime) -> None`
  - `empty(listing_id: str) -> ListingStats`

- [ ] **Step 1: Write the failing tests**, appended to `backend/tests/test_ext_service.py`:

```python
from app.connectors.base import ShopInfo
from app.models import ExtListingCache, Shop
from app.services.ext import (
    QuotaState, cached_payloads, from_db, from_payload, parse_ids, shop_stats, store_payloads,
)


def shop_info(sold):
    return ShopInfo(shop_id=1, name="UsShop", url=None, icon_url=None, opened_at=None, sold_count=sold,
                    favorers=None, listing_count=None, review_average=None, review_count=None)


def seed_history(session, lid="501", days=8):
    """Day d (0..days-1, ending TODAY): views 100+50d, favorites 10+2d, shop sold 1000+10d."""
    for d in range(days):
        day = TODAY - timedelta(days=days - 1 - d)
        upsert_product(session, make_product(
            source="etsy", external_id=lid, listed_at=datetime(2026, 11, 18), keyword=None,
            views=100 + 50 * d, favorites=10 + 2 * d, tags=["nurse shirt", "rn gift"], shop=shop_info(1000 + 10 * d),
        ), day)
    session.commit()


def test_parse_ids_keeps_digits_dedupes_and_caps():
    assert parse_ids("12, 34,abc,12,,56") == ["12", "34", "56"]
    try:
        parse_ids(",".join(str(i) for i in range(101)))
    except ValueError:
        pass
    else:
        raise AssertionError("expected ValueError")


def test_from_db_reads_latest_snapshot_and_deltas(session):
    seed_history(session)
    stats = from_db(session, ["501", "999"], TODAY)
    assert list(stats) == ["501"]
    s = stats["501"]
    assert (s.views, s.favorites, s.age_days) == (450, 24, 20)
    assert s.views_per_day == 22.5
    assert (s.d1_views, s.d7_views, s.d1_favorites, s.d7_favorites) == (50, 350, 2, 14)
    assert s.tags == ["nurse shirt", "rn gift"]
    assert s.source == "db" and s.tracked is False
    assert s.shop.id == 1 and s.shop.sold_count == 1070 and s.shop.sold_per_day_7d == 10.0


def test_from_db_skips_stale_products(session):
    upsert_product(session, make_product(source="etsy", external_id="600", keyword=None, views=5),
                   TODAY - timedelta(days=3))
    session.commit()
    assert from_db(session, ["600"], TODAY) == {}


def test_from_db_marks_tracked(session):
    product = track(session, "903", listed_at=datetime(2026, 12, 1))
    assert product.id
    assert from_db(session, ["903"], TODAY)["903"].tracked is True


def test_shop_stats_marks_watched(session):
    seed_history(session)
    session.get(Shop, 1).watched_at = datetime(2026, 12, 8)
    session.commit()
    assert shop_stats(session, [1])[1].tracked is True
    assert shop_stats(session, []) == {}


def test_from_payload_without_history():
    listing = {
        "listing_id": 777, "title": "Nurse &amp; RN Shirt", "views": 300, "num_favorers": 12,
        "tags": ["Nurse Shirt", "rn"], "price": {"amount": 2499, "divisor": 100, "currency_code": "USD"},
        "original_creation_timestamp": 1764460800,  # 2025-11-30 UTC
        "shop": {"shop_id": 55, "shop_name": "Far", "transaction_sold_count": 900},
    }
    s = from_payload(listing, TODAY, {}, "live", datetime(2026, 12, 8, 10))
    assert (s.listing_id, s.title, s.price, s.currency) == ("777", "Nurse & RN Shirt", 24.99, "USD")
    assert (s.views, s.favorites, s.age_days) == (300, 12, 373)
    assert s.views_per_day == round(300 / 373, 2)
    assert s.d7_views is None and s.tags == ["nurse shirt", "rn"]
    assert (s.shop.id, s.shop.name, s.shop.sold_count, s.shop.sold_per_day_7d) == (55, "Far", 900, None)
    assert s.source == "live" and s.updated_at == datetime(2026, 12, 8, 10)


def test_cache_round_trip_and_expiry(session):
    now = datetime(2026, 12, 8, 12)
    store_payloads(session, {"1": {"listing_id": 1}, "2": None}, now - timedelta(hours=7))
    store_payloads(session, {"3": {"listing_id": 3}}, now)
    session.commit()
    got = cached_payloads(session, ["1", "2", "3"], now)
    assert list(got) == ["3"] and got["3"][0] == {"listing_id": 3}
    store_payloads(session, {}, now + timedelta(days=2))  # storing also drops rows older than a day
    session.commit()
    assert session.get(ExtListingCache, "1") is None


def test_quota_state():
    assert QuotaState().low(800) is False
    assert QuotaState(799).low(800) is True
    assert QuotaState(800).low(800) is False
```

- [ ] **Step 2: Run to verify failure**

Run: `cd backend && uv run pytest tests/test_ext_service.py -q`
Expected: FAIL (`ModuleNotFoundError: app.services.ext`).

- [ ] **Step 3: Implement** `backend/app/services/ext.py`:

```python
"""Numbers for the browser extension: DB first, then a 6-hour cache of live Etsy lookups."""

import html
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.connectors.etsy import _created_at, _tags
from app.models import ExtListingCache, ExtTrackedListing, Product, ProductSnapshot, Shop
from app.pipeline.listing_signals import trim_images
from app.services.shops import shop_metrics, window_delta

CACHE_TTL = timedelta(hours=6)
CACHE_KEEP = timedelta(days=1)  # rows older than this are deleted whenever new ones are stored
MAX_IDS = 100
FRESH_DAYS = 1  # a DB product answers only when its latest snapshot is at most this old
HISTORY_DAYS = 10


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


@dataclass
class QuotaState:
    """Last x-remaining-today the API process saw (scans run elsewhere; Etsy's header counts their use too)."""

    remaining_today: int | None = None

    def low(self, reserve: int) -> bool:
        return self.remaining_today is not None and self.remaining_today < reserve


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
```


`trim_images` mutates its argument, so it is called on a shallow copy (`trim_images(dict(payload))`).

- [ ] **Step 4: Run tests**

Run: `cd backend && uv run pytest tests/test_ext_service.py -q`
Expected: PASS. If the age assertions are off by one, recompute from `TODAY` (2026-12-08) and the fixture dates and fix the **test** constant. The rule is: age = days between `listed_at.date()` and today, minimum 1.

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/ext.py backend/tests/test_ext_service.py
git commit -m "feat(ext): listing stats from DB snapshots, cache and live payloads"
```

---

### Task 4: `/api/ext` listings, history, status

**Files:**
- Modify: `backend/app/api/schemas.py` (append), `backend/app/main.py`
- Create: `backend/app/api/ext.py`
- Test: `backend/tests/test_api_ext.py` (create)

**Interfaces:**
- Consumes: Task 3 service; `EtsySignalsClient` (Task 2); `load_signals_config().quota_reserve`; `utc_today`, `utcnow` from `app.clock`.
- Produces HTTP:
  - `GET /api/ext/listings?ids=` → `ExtListingsOut{listings: list[ExtListingOut], quota_low: bool, live_error: str | None}`. Listings come back in request order, one entry per id.
  - `GET /api/ext/listings/{listing_id}/history` → `list[ExtHistoryPoint{date, views, favorites}]`
  - `GET /api/ext/status` → `ExtStatusOut{ok: bool, remaining_today: int | None, quota_low: bool}`
- `app.state.etsy_quota: QuotaState`

- [ ] **Step 1: Write the failing tests** in `backend/tests/test_api_ext.py`:

```python
from datetime import datetime, timedelta

import httpx
import respx

from app.clock import utc_today
from app.connectors.base import ShopInfo
from app.pipeline.store import upsert_product
from tests.fakes import make_product

API = "https://openapi.etsy.com/v3/application"
BATCH = f"{API}/listings/batch"
US_SHOP = {"shop_id": 55, "shop_name": "Far", "is_shop_us_based": True, "transaction_sold_count": 900}


def live_listing(lid, title="Nurse Shirt", shop=US_SHOP, currency="USD"):
    return {"listing_id": lid, "title": title, "views": 300, "num_favorers": 12, "tags": ["nurse"],
            "price": {"amount": 2500, "divisor": 100, "currency_code": currency},
            "original_creation_timestamp": 1764460800, "url": f"https://www.etsy.com/listing/{lid}",
            "images": [{"url_570xN": "https://img/x.jpg"}], "shop": shop}


def seed(session, lid="501"):
    today = utc_today()
    shop = ShopInfo(shop_id=1, name="UsShop", url=None, icon_url=None, opened_at=None, sold_count=1000,
                    favorers=None, listing_count=None, review_average=None, review_count=None)
    for d in (1, 0):
        upsert_product(session, make_product(source="etsy", external_id=lid, keyword=None,
                                             listed_at=datetime(2026, 11, 1), views=100 - 10 * d,
                                             favorites=5, shop=shop), today - timedelta(days=d))
    session.commit()


def test_listings_from_db_without_etsy_calls(client, session):
    seed(session)
    with respx.mock(assert_all_called=False) as mock:
        route = mock.get(url__startswith=BATCH)
        body = client.get("/api/ext/listings?ids=501").json()
    assert route.call_count == 0
    assert body["quota_low"] is False and body["live_error"] is None
    (item,) = body["listings"]
    assert item["listing_id"] == "501" and item["source"] == "db" and item["views"] == 100
    assert item["d1_views"] == 10


def test_live_then_cache_and_order(client, session):
    seed(session)
    with respx.mock:
        route = respx.get(url__startswith=BATCH).mock(return_value=httpx.Response(
            200, json={"count": 1, "results": [live_listing(777)]}, headers={"x-remaining-today": "4000"}))
        first = client.get("/api/ext/listings?ids=777,501,888").json()
        second = client.get("/api/ext/listings?ids=777,888").json()
    assert route.call_count == 1
    assert [i["listing_id"] for i in first["listings"]] == ["777", "501", "888"]
    assert [i["source"] for i in first["listings"]] == ["live", "db", None]
    assert [i["source"] for i in second["listings"]] == ["cache", None]  # 888: Etsy returned nothing, cached too
    assert first["listings"][2]["views"] is None


def test_low_quota_skips_live_calls(client):
    with respx.mock:
        route = respx.get(url__startswith=BATCH).mock(return_value=httpx.Response(
            200, json={"count": 1, "results": [live_listing(1)]}, headers={"x-remaining-today": "500"}))
        client.get("/api/ext/listings?ids=1")
        body = client.get("/api/ext/listings?ids=2").json()
    assert route.call_count == 1
    assert body["quota_low"] is True and body["listings"][0]["source"] is None
    assert client.get("/api/ext/status").json() == {"ok": True, "remaining_today": 500, "quota_low": True}


def test_etsy_failure_is_reported_not_raised(client):
    with respx.mock:
        respx.get(url__startswith=BATCH).mock(return_value=httpx.Response(403, json={"error": "nope"}))
        body = client.get("/api/ext/listings?ids=3").json()
    assert body["live_error"] and body["listings"][0]["source"] is None


def test_too_many_ids_is_422(client):
    assert client.get("/api/ext/listings?ids=" + ",".join(str(i) for i in range(101))).status_code == 422


def test_history(client, session):
    seed(session)
    points = client.get("/api/ext/listings/501/history").json()
    assert [p["views"] for p in points] == [90, 100]
    assert client.get("/api/ext/listings/999/history").json() == []
```

- [ ] **Step 2: Run to verify failure**

Run: `cd backend && uv run pytest tests/test_api_ext.py -q`
Expected: FAIL (404 on `/api/ext/...`).

- [ ] **Step 3: Add schemas** to the end of `backend/app/api/schemas.py`:

```python
class ExtShopOut(BaseModel):
    id: int | None
    name: str | None
    sold_count: int | None
    sold_per_day_7d: float | None
    tracked: bool


class ExtListingOut(BaseModel):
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
    shop: ExtShopOut | None
    tracked: bool
    source: str | None
    updated_at: datetime | None


class ExtListingsOut(BaseModel):
    listings: list[ExtListingOut]
    quota_low: bool
    live_error: str | None


class ExtHistoryPoint(BaseModel):
    date: date
    views: int | None
    favorites: int | None


class ExtStatusOut(BaseModel):
    ok: bool
    remaining_today: int | None
    quota_low: bool
```

- [ ] **Step 4: Implement the router** `backend/app/api/ext.py`:

```python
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
```

In `backend/app/main.py`:
- add `from app.api import ext as ext_api`;
- add `from app.services.ext import QuotaState`;
- after `app.state.scan_lock = threading.Lock()`, add `app.state.etsy_quota = QuotaState()`;
- add `ext_api` to the router tuple.

Also, in `test_low_quota_skips_live_calls`, the default `EtsySignalsClient` waits `min_interval=0.2` s between requests. That is fine because each test makes at most two calls.

- [ ] **Step 5: Run tests**

Run: `cd backend && uv run pytest tests/test_api_ext.py tests/test_ext_service.py -q`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/app/api/ext.py backend/app/api/schemas.py backend/app/main.py backend/tests/test_api_ext.py
git commit -m "feat(ext): /api/ext listings (db, cache, live with quota guard), history, status"
```

---

### Task 5: Tracking, shops and the tracked list

**Files:**
- Modify: `backend/app/api/ext.py`, `backend/app/api/schemas.py`, `backend/app/services/ext.py`
- Test: `backend/tests/test_api_ext.py` (append)

**Interfaces:**
- Consumes: `_to_product` (`app/connectors/etsy.py`), `shop_info_from_payload`, `upsert_product`, `upsert_shop` (`app/pipeline/store.py`), `ListingSignal`, `ExtTrackedListing`, `Shop`, `ShopSnapshot`.
- Produces:
  - `OUT_OF_SCOPE = "Ngoài phạm vi Radar (áo POD, shop Mỹ, giá USD) nên không theo dõi được."` in `app.services.ext`
  - `track_listing(session, payload: dict, today) -> Product`, which raises `OutOfScope` (exception class in `app.services.ext`)
  - `POST|DELETE /api/ext/track/listings/{listing_id}` → `{"tracked": bool}`
  - `POST|DELETE /api/ext/track/shops/{shop_id}` → `{"tracked": bool}`
  - `GET /api/ext/tracked?limit=10` → `list[ExtTrackedOut{listing_id, title, image_url, added_at}]`
  - `GET /api/ext/shops/by-name/{name}` → `ExtShopDetailOut{id, name, url, sold_count, sold_per_day_7d, tracked, source, history: list[{date, sold_count}], quota_low}`; 404 when not found

- [ ] **Step 1: Write the failing tests** (append to `backend/tests/test_api_ext.py`):

```python
from sqlalchemy import select

from app.models import ExtTrackedListing, ListingSignal, Product, Shop


def test_track_listing_live_then_untrack(client, session):
    with respx.mock:
        respx.get(url__startswith=BATCH).mock(return_value=httpx.Response(
            200, json={"count": 1, "results": [live_listing(777)]}, headers={"x-remaining-today": "4000"}))
        res = client.post("/api/ext/track/listings/777")
    assert res.status_code == 200 and res.json() == {"tracked": True}
    product = session.scalar(select(Product).where(Product.external_id == "777"))
    assert session.get(ListingSignal, product.id).discovery_query == "extension"
    assert session.get(ExtTrackedListing, product.id) is not None
    assert client.get("/api/ext/listings?ids=777").json()["listings"][0]["tracked"] is True
    assert [t["listing_id"] for t in client.get("/api/ext/tracked").json()] == ["777"]
    assert client.delete("/api/ext/track/listings/777").json() == {"tracked": False}
    session.expire_all()
    assert session.get(ExtTrackedListing, product.id) is None


def test_track_out_of_scope_listing_is_422(client):
    with respx.mock:
        respx.get(url__startswith=BATCH).mock(return_value=httpx.Response(
            200, json={"count": 1, "results": [live_listing(5, title="Coffee Mug")]}))
        res = client.post("/api/ext/track/listings/5")
    assert res.status_code == 422 and "Ngoài phạm vi Radar" in res.json()["detail"]


def test_track_missing_listing_is_404(client):
    with respx.mock:
        respx.get(url__startswith=BATCH).mock(return_value=httpx.Response(200, json={"count": 0, "results": []}))
        assert client.post("/api/ext/track/listings/6").status_code == 404


def test_shop_by_name_from_db_and_track(client, session):
    seed(session)  # shop 1 "UsShop"
    body = client.get("/api/ext/shops/by-name/usshop").json()
    assert body["id"] == 1 and body["source"] == "db" and len(body["history"]) == 2
    assert client.post("/api/ext/track/shops/1").json() == {"tracked": True}
    assert client.get("/api/ext/shops/by-name/UsShop").json()["tracked"] is True
    assert client.delete("/api/ext/track/shops/1").json() == {"tracked": False}


def test_shop_by_name_live_and_track_unknown_shop(client, session):
    with respx.mock:
        respx.get(url__startswith=f"{API}/shops?").mock(return_value=httpx.Response(
            200, json={"count": 1, "results": [US_SHOP]}))
        respx.get(f"{API}/shops/55").mock(return_value=httpx.Response(200, json=US_SHOP))
        body = client.get("/api/ext/shops/by-name/Far").json()
        assert body["source"] == "live" and body["sold_count"] == 900 and body["history"] == []
        assert client.post("/api/ext/track/shops/55").json() == {"tracked": True}
    assert session.get(Shop, 55).watched_at is not None


def test_track_non_us_shop_is_422(client):
    with respx.mock:
        respx.get(f"{API}/shops/56").mock(return_value=httpx.Response(
            200, json={**US_SHOP, "shop_id": 56, "is_shop_us_based": False}))
        assert client.post("/api/ext/track/shops/56").status_code == 422


def test_unknown_shop_name_is_404(client):
    with respx.mock:
        respx.get(url__startswith=f"{API}/shops?").mock(return_value=httpx.Response(200, json={"count": 0, "results": []}))
        assert client.get("/api/ext/shops/by-name/Nobody").status_code == 404
```

- [ ] **Step 2: Run to verify failure**

Run: `cd backend && uv run pytest tests/test_api_ext.py -q`
Expected: the new tests FAIL with 404/405.

- [ ] **Step 3: Service additions** (append to `backend/app/services/ext.py`; add the imports at the top):

```python
from app.connectors.etsy import _to_product
from app.models import ListingSignal
from app.pipeline.store import upsert_product

OUT_OF_SCOPE = "Ngoài phạm vi Radar (áo POD, shop Mỹ, giá USD) nên không theo dõi được."


class OutOfScope(Exception):
    pass


def track_listing(session: Session, payload: dict[str, Any], today: date) -> Product:
    """Store the listing with today's snapshot and mark it for daily refresh by the scans."""
    item = _to_product(payload, None, 0)
    if item is None:
        raise OutOfScope(OUT_OF_SCOPE)
    product = upsert_product(session, item, today)
    if session.get(ListingSignal, product.id) is None:
        session.add(ListingSignal(product_id=product.id, discovered_on=today, discovery_query="extension",
                                  status="calibrating"))
    if session.get(ExtTrackedListing, product.id) is None:
        session.add(ExtTrackedListing(product_id=product.id, added_at=utcnow()))
    session.flush()
    return product
```

Add `from app.clock import utcnow` to the top-level imports of `app/services/ext.py`.

- [ ] **Step 4: Schemas** (append to `backend/app/api/schemas.py`):

```python
class ExtTrackedOut(BaseModel):
    listing_id: str
    title: str
    image_url: str | None
    added_at: datetime


class ExtShopPoint(BaseModel):
    date: date
    sold_count: int | None


class ExtShopDetailOut(BaseModel):
    id: int
    name: str
    url: str | None
    sold_count: int | None
    sold_per_day_7d: float | None
    tracked: bool
    source: str  # db | live
    history: list[ExtShopPoint]
    quota_low: bool
```

- [ ] **Step 5: Routes** (append to `backend/app/api/ext.py`; extend the imports):

```python
from sqlalchemy import func

from app.api.schemas import ExtShopDetailOut, ExtTrackedOut
from app.connectors.etsy import shop_info_from_payload
from app.models import ExtTrackedListing, Shop, ShopSnapshot
from app.pipeline.store import upsert_shop
from app.services.ext import OutOfScope, track_listing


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
            quota(request).remaining_today = client.remaining_today
    except ConnectorError as exc:
        raise HTTPException(502, f"Etsy lỗi: {exc}") from exc
    if payload is None:
        raise HTTPException(404, "Không tìm thấy shop trên Etsy")
    return {"id": int(payload["shop_id"]), "name": payload.get("shop_name") or name, "url": payload.get("url"),
            "sold_count": payload.get("transaction_sold_count"), "sold_per_day_7d": None, "tracked": False,
            "source": "live", "history": [], "quota_low": quota_low(request)}
```

Also import `OUT_OF_SCOPE` from `app.services.ext` in `ext.py`.

`listing_payload` reuses a cached payload only when it is complete, meaning it has both `shop` and `price` objects. Otherwise it fetches live, because `_to_product` needs both objects to decide scope.

- [ ] **Step 6: Run the whole backend suite**

Run: `cd backend && uv run pytest -q`
Expected: all PASS (about 3 s plus the new tests).

- [ ] **Step 7: Commit**

```bash
git add backend/app/api/ext.py backend/app/api/schemas.py backend/app/services/ext.py backend/tests/test_api_ext.py
git commit -m "feat(ext): track/untrack listings and shops, tracked list, shop lookup by name"
```

---

### Task 6: Extension scaffold, types and formatting

**Files:**
- Create: `extension/package.json`, `extension/wxt.config.ts`, `extension/tsconfig.json`, `extension/vitest.config.ts`, `extension/.gitignore`, `extension/lib/types.ts`, `extension/lib/format.ts`, `extension/tests/format.test.ts`, `extension/public/icon/128.png`

**Interfaces:**
- Produces (`lib/types.ts`): `ShopStats`, `ListingStats`, `ListingsResponse`, `HistoryPoint`, `ShopDetail`, `TrackedItem`, `StatusResponse`, `Metric`, `Condition`, `RuleSet`, `Settings`, `ApiError`, `Result<T>`. Their field names exactly match the API JSON from Tasks 4–5.
- Produces (`lib/format.ts`): `DASH`, `compact(n)`, `signed(n)`, `perDay(n)`, `ago(ms, now?)`.

- [ ] **Step 1: Scaffold.** Create `extension/package.json`:

```json
{
  "name": "pod-radar-etsy-extension",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "wxt",
    "build": "wxt build",
    "zip": "wxt zip",
    "postinstall": "wxt prepare",
    "test": "vitest run"
  },
  "dependencies": {
    "jszip": "^3.10.1",
    "react": "19.2.8",
    "react-dom": "19.2.8",
    "recharts": "^3.10.1"
  },
  "devDependencies": {
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "@wxt-dev/module-react": "^1.2.2",
    "happy-dom": "^21.0.4",
    "typescript": "^5",
    "vitest": "^5.1.2",
    "wxt": "^0.21.5"
  }
}
```

`extension/wxt.config.ts`:
```ts
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'POD Radar cho Etsy',
    description: 'Số liệu POD Trend Radar ngay trên trang Etsy',
    permissions: ['storage'],
    host_permissions: [
      'https://www.etsy.com/*',
      'https://i.etsystatic.com/*',
      'https://*.sslip.io/*',
      'http://localhost:8020/*',
      'http://localhost:3737/*',
    ],
  },
});
```

`extension/tsconfig.json`:
```json
{
  "extends": "./.wxt/tsconfig.json",
  "compilerOptions": { "jsx": "react-jsx", "strict": true, "noUnusedLocals": true }
}
```

`extension/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  plugins: [WxtVitest()],
  test: { environment: 'happy-dom' },
});
```

`extension/.gitignore`:
```
node_modules/
.output/
.wxt/
```

Icon: `mkdir -p extension/public/icon && cp frontend/public/<an existing png icon> extension/public/icon/128.png`. Pick one with `ls frontend/public`. If there is no PNG, skip the icon; WXT builds without one.

Run: `cd extension && npm install`
Expected: installs, then `wxt prepare` generates `.wxt/`.

If `WxtVitest` is not exported from `wxt/testing/vitest-plugin` in this WXT version, read `node_modules/wxt/package.json` "exports" to find the testing entry, and use it.

- [ ] **Step 2: Types** `extension/lib/types.ts`:

```ts
export interface ShopStats {
  id: number | null;
  name: string | null;
  sold_count: number | null;
  sold_per_day_7d: number | null;
  tracked: boolean;
}

export interface ListingStats {
  listing_id: string;
  title: string | null;
  price: number | null;
  currency: string | null;
  views: number | null;
  favorites: number | null;
  age_days: number | null;
  views_per_day: number | null;
  d1_views: number | null;
  d7_views: number | null;
  d1_favorites: number | null;
  d7_favorites: number | null;
  tags: string[];
  shop: ShopStats | null;
  tracked: boolean;
  source: 'db' | 'cache' | 'live' | null;
  updated_at: string | null;
}

export interface ListingsResponse { listings: ListingStats[]; quota_low: boolean; live_error: string | null }
export interface HistoryPoint { date: string; views: number | null; favorites: number | null }
export interface ShopDetail {
  id: number;
  name: string;
  url: string | null;
  sold_count: number | null;
  sold_per_day_7d: number | null;
  tracked: boolean;
  source: 'db' | 'live';
  history: { date: string; sold_count: number | null }[];
  quota_low: boolean;
}
export interface TrackedItem { listing_id: string; title: string; image_url: string | null; added_at: string }
export interface StatusResponse { ok: boolean; remaining_today: number | null; quota_low: boolean }

export type Metric = 'views_per_day' | 'favorites' | 'age_days' | 'd7_views' | 'd7_favorites' | 'shop_sold_per_day_7d';
export interface Condition { metric: Metric; op: '>' | '<'; value: number }
export interface RuleSet { id: string; name: string; color: string; enabled: boolean; conditions: Condition[] }

export interface Settings {
  radarUrl: string;
  user: string;
  password: string;
  enabled: boolean;
  showCards: boolean;
  showPanel: boolean;
  panelOpen: boolean;
  rules: RuleSet[];
}

export interface ApiError { kind: 'auth' | 'offline' | 'quota' | 'scope' | 'error'; message: string }
export type Result<T> = { ok: true; data: T; stale?: boolean; cachedAt?: number } | { ok: false; error: ApiError };
```

- [ ] **Step 3: Failing test** `extension/tests/format.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DASH, ago, compact, perDay, signed } from '../lib/format';

describe('format', () => {
  it('compact', () => {
    expect(compact(null)).toBe(DASH);
    expect(compact(undefined)).toBe(DASH);
    expect(compact(0)).toBe('0');
    expect(compact(999)).toBe('999');
    expect(compact(12_345)).toBe('12.3k');
    expect(compact(2_000_000)).toBe('2M');
  });
  it('signed', () => {
    expect(signed(null)).toBe(DASH);
    expect(signed(1200)).toBe('+1.2k');
    expect(signed(-5)).toBe('-5');
    expect(signed(0)).toBe('0');
  });
  it('perDay', () => {
    expect(perDay(null)).toBe(DASH);
    expect(perDay(85.4)).toBe('85/ngày');
    expect(perDay(2.345)).toBe('2.3/ngày');
  });
  it('ago', () => {
    const now = 1_000_000_000;
    expect(ago(now - 30_000, now)).toBe('vừa xong');
    expect(ago(now - 5 * 60_000, now)).toBe('5 phút trước');
    expect(ago(now - 3 * 3_600_000, now)).toBe('3 giờ trước');
    expect(ago(now - 2 * 86_400_000, now)).toBe('2 ngày trước');
  });
});
```

Run: `cd extension && npm test`
Expected: FAIL (cannot resolve `../lib/format`).

- [ ] **Step 4: Implement** `extension/lib/format.ts`:

```ts
export const DASH = '—';

function oneDecimal(x: number): string {
  return String(Math.round(x * 10) / 10);
}

export function compact(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return DASH;
  const a = Math.abs(n);
  if (a >= 1_000_000) return oneDecimal(n / 1_000_000) + 'M';
  if (a >= 1_000) return oneDecimal(n / 1_000) + 'k';
  return String(Math.round(n));
}

export function signed(n: number | null | undefined): string {
  if (n == null) return DASH;
  return (n > 0 ? '+' : '') + compact(n);
}

export function perDay(n: number | null | undefined): string {
  if (n == null) return DASH;
  return (n >= 10 ? String(Math.round(n)) : oneDecimal(n)) + '/ngày';
}

export function ago(ms: number, now: number = Date.now()): string {
  const s = Math.max(0, now - ms) / 1000;
  if (s < 60) return 'vừa xong';
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  return `${Math.floor(s / 86400)} ngày trước`;
}
```

- [ ] **Step 5: Run tests and type check**

Run: `cd extension && npm test && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 6: Commit**

```bash
git add extension/package.json extension/package-lock.json extension/wxt.config.ts extension/tsconfig.json \
  extension/vitest.config.ts extension/.gitignore extension/lib extension/tests extension/public
git commit -m "feat(extension): WXT scaffold, shared types, number formatting"
```

---

### Task 7: Highlight rules and settings

**Files:**
- Create: `extension/lib/highlight.ts`, `extension/lib/settings.ts`, `extension/tests/highlight.test.ts`

**Interfaces:**
- Consumes: `ListingStats`, `Metric`, `RuleSet`, `Settings` (Task 6).
- Produces:
  - `METRIC_LABELS: Record<Metric, string>`
  - `DEFAULT_RULES: RuleSet[]`
  - `metricValue(l, m): number | null`
  - `matches(l, rule): boolean`
  - `matchingRules(l, rules): RuleSet[]`
  - `DEFAULT_SETTINGS`
  - `loadSettings(): Promise<Settings>`
  - `saveSettings(patch): Promise<Settings>`
  - `onSettingsChanged(cb): void`

- [ ] **Step 1: Failing test** `extension/tests/highlight.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, matches, matchingRules, metricValue } from '../lib/highlight';
import type { ListingStats, RuleSet } from '../lib/types';

const base: ListingStats = {
  listing_id: '1', title: 't', price: 20, currency: 'USD', views: 900, favorites: 40, age_days: 10,
  views_per_day: 90, d1_views: 50, d7_views: 400, d1_favorites: 3, d7_favorites: 20, tags: [],
  shop: { id: 1, name: 's', sold_count: 5000, sold_per_day_7d: 25, tracked: false },
  tracked: false, source: 'db', updated_at: null,
};

const rule = (over: Partial<RuleSet>): RuleSet => ({ id: 'r', name: 'R', color: '#f00', enabled: true, conditions: [], ...over });

describe('highlight', () => {
  it('reads shop metric from nested shop', () => {
    expect(metricValue(base, 'shop_sold_per_day_7d')).toBe(25);
    expect(metricValue({ ...base, shop: null }, 'shop_sold_per_day_7d')).toBeNull();
  });
  it('AND of conditions', () => {
    const r = rule({ conditions: [{ metric: 'age_days', op: '<', value: 30 }, { metric: 'views_per_day', op: '>', value: 30 }] });
    expect(matches(base, r)).toBe(true);
    expect(matches({ ...base, age_days: 40 }, r)).toBe(false);
  });
  it('null never matches, disabled and empty rules never match', () => {
    const r = rule({ conditions: [{ metric: 'd7_views', op: '>', value: 1 }] });
    expect(matches({ ...base, d7_views: null }, r)).toBe(false);
    expect(matches(base, { ...r, enabled: false })).toBe(false);
    expect(matches(base, rule({}))).toBe(false);
  });
  it('defaults', () => {
    expect(matchingRules(base, DEFAULT_RULES).map((r) => r.name)).toEqual(['Mới & nóng', 'Shop bán chạy']);
  });
});
```

Run: `cd extension && npm test`
Expected: FAIL (missing module).

- [ ] **Step 2: Implement** `extension/lib/highlight.ts`:

```ts
import type { ListingStats, Metric, RuleSet } from './types';

export const METRIC_LABELS: Record<Metric, string> = {
  views_per_day: 'Views/ngày',
  favorites: 'Favorites',
  age_days: 'Tuổi (ngày)',
  d7_views: 'Δ views 7 ngày',
  d7_favorites: 'Δ favorites 7 ngày',
  shop_sold_per_day_7d: 'Shop bán/ngày (ước tính)',
};

export const DEFAULT_RULES: RuleSet[] = [
  {
    id: 'new-hot', name: 'Mới & nóng', color: '#e8590c', enabled: true,
    conditions: [{ metric: 'age_days', op: '<', value: 30 }, { metric: 'views_per_day', op: '>', value: 30 }],
  },
  {
    id: 'shop-hot', name: 'Shop bán chạy', color: '#2f9e44', enabled: true,
    conditions: [{ metric: 'shop_sold_per_day_7d', op: '>', value: 20 }],
  },
];

export function metricValue(l: ListingStats, m: Metric): number | null {
  if (m === 'shop_sold_per_day_7d') return l.shop?.sold_per_day_7d ?? null;
  return l[m];
}

export function matches(l: ListingStats, rule: RuleSet): boolean {
  if (!rule.enabled || rule.conditions.length === 0) return false;
  return rule.conditions.every((c) => {
    const v = metricValue(l, c.metric);
    if (v == null) return false;
    return c.op === '>' ? v > c.value : v < c.value;
  });
}

export function matchingRules(l: ListingStats, rules: RuleSet[]): RuleSet[] {
  return rules.filter((r) => matches(l, r));
}
```

`extension/lib/settings.ts`:
```ts
import { browser } from 'wxt/browser';
import { DEFAULT_RULES } from './highlight';
import type { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  radarUrl: 'https://207-211-166-68.sslip.io',
  user: 'radar',
  password: '',
  enabled: true,
  showCards: true,
  showPanel: true,
  panelOpen: true,
  rules: DEFAULT_RULES,
};

export async function loadSettings(): Promise<Settings> {
  const { settings } = await browser.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...((settings as Partial<Settings>) ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...patch };
  await browser.storage.local.set({ settings: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) {
      cb({ ...DEFAULT_SETTINGS, ...(changes.settings.newValue as Partial<Settings>) });
    }
  });
}
```

- [ ] **Step 3: Run tests and type check**

Run: `cd extension && npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add extension/lib/highlight.ts extension/lib/settings.ts extension/tests/highlight.test.ts
git commit -m "feat(extension): highlight rules and settings storage"
```

---

### Task 8: Etsy DOM readers with captured fixtures

**Files:**
- Create: `extension/lib/etsy-dom.ts`, `extension/tests/etsy-dom.test.ts`, `extension/tests/fixtures/search.html`, `extension/tests/fixtures/listing.html`, `extension/tests/fixtures/shop.html`

**Interfaces:**
- Produces:
  - `PageKind = 'listing' | 'shop' | 'other'`
  - `pageKind(url): PageKind`
  - `listingIdFromUrl(url): string | null`
  - `shopNameFromUrl(url): string | null`
  - `interface Card { id: string; el: HTMLElement; mount: HTMLElement }`
  - `findCards(root: ParentNode): Card[]`
  - `interface Badges { bestseller: boolean; popularNow: boolean; etsyPick: boolean; freeShipping: boolean }`
  - `readBadges(el: Element): Badges`
  - `listingImageUrls(doc: Document): string[]`
  - `listingShopName(doc: Document): string | null`
  - `shopIdFromPage(doc: Document): string | null`

Fixtures were captured from live etsy.com on 2026-12-08 into `../etsy-ext/reference/fixtures/{search,listing,shop}.json`, in the sibling project `/Users/duyphuong/Phuong-data/pod/etsy-ext`. Each file is `{"html": "...", ...}`. Facts observed:
- **Search page:** cards are `div.v2-listing-card[data-listing-id]` (60 per page). Nested elements repeat `data-listing-id`. `.v2-listing-card__info` exists in every card. Badge text ("Bestseller", "Popular now") is in the card's text.
- **Listing page:** images are `li[data-palette-listing-image] img[data-src-zoom-image]`. `script[type="application/ld+json"]` with `"@type":"Product"` has `brand.name` = the shop name. `#listing-page-cart a[href*="/shop/"]` links the shop.
- **Shop page:** cards use the same `div.v2-listing-card[data-listing-id]`; `[data-shop-id]` carries the shop id.

- [ ] **Step 1: Copy fixtures**

```bash
mkdir -p extension/tests/fixtures
for n in search listing shop; do
  python3 -I -c "import json,sys; sys.stdout.write(json.load(open(sys.argv[1]))['html'])" \
    /Users/duyphuong/Phuong-data/pod/etsy-ext/reference/fixtures/$n.json > extension/tests/fixtures/$n.html
done
grep -o 'data-listing-id="[0-9]*"' extension/tests/fixtures/search.html | sort -u
grep -o 'data-shop-id="[0-9]*"' extension/tests/fixtures/shop.html | head -1
```
Expected:
- search ids include `1850094788`, `4603984426` and `4398499238`;
- the shop shows `data-shop-id="56479756"`.

If the sibling folder is gone, recapture the fixtures. Use chrome-devtools `new_page` on `https://www.etsy.com/search?q=nurse+shirt`, then run `evaluate_script` to save the `outerHTML` of three `div.v2-listing-card[data-listing-id]` cards. Do the same for a listing page and a shop page. Then update the expected ids in the test.

- [ ] **Step 2: Failing test** `extension/tests/etsy-dom.test.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  findCards, listingIdFromUrl, listingImageUrls, listingShopName, pageKind, readBadges, shopIdFromPage, shopNameFromUrl,
} from '../lib/etsy-dom';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', `${name}.html`), 'utf8');
const load = (name: string) => {
  document.open();
  document.write(fixture(name));
  document.close();
};

describe('urls', () => {
  it('page kind and ids', () => {
    expect(pageKind('https://www.etsy.com/listing/4603984426/have-you')).toBe('listing');
    expect(pageKind('https://www.etsy.com/vn/listing/4603984426/x')).toBe('listing');
    expect(pageKind('https://www.etsy.com/shop/FlaireAura?ref=x')).toBe('shop');
    expect(pageKind('https://www.etsy.com/search?q=nurse')).toBe('other');
    expect(listingIdFromUrl('https://www.etsy.com/listing/4603984426/x?y=1')).toBe('4603984426');
    expect(listingIdFromUrl('https://www.etsy.com/search')).toBeNull();
    expect(shopNameFromUrl('https://www.etsy.com/shop/FlaireAura?ref=x')).toBe('FlaireAura');
  });
});

describe('search page', () => {
  beforeEach(() => load('search'));
  it('finds one card per listing with an info mount', () => {
    const cards = findCards(document);
    expect(cards.map((c) => c.id)).toEqual(['1850094788', '4603984426', '4398499238']);
    for (const c of cards) expect(c.mount.classList.contains('v2-listing-card__info')).toBe(true);
  });
  it('reads badges', () => {
    const [plain, popular, best] = findCards(document);
    expect(readBadges(plain.el).bestseller).toBe(false);
    expect(readBadges(popular.el).popularNow).toBe(true);
    expect(readBadges(best.el).bestseller).toBe(true);
  });
});

describe('listing page', () => {
  beforeEach(() => load('listing'));
  it('images and shop name', () => {
    const urls = listingImageUrls(document);
    expect(urls.length).toBeGreaterThan(0);
    expect(new Set(urls).size).toBe(urls.length);
    for (const u of urls) expect(u.startsWith('https://i.etsystatic.com/')).toBe(true);
    expect(listingShopName(document)).toBe('FlaireAura');
  });
});

describe('shop page', () => {
  beforeEach(() => load('shop'));
  it('shop id and cards', () => {
    expect(shopIdFromPage(document)).toBe('56479756');
    expect(findCards(document).length).toBe(2);
  });
});
```

Run: `cd extension && npm test`
Expected: FAIL (missing module).

- [ ] **Step 3: Implement** `extension/lib/etsy-dom.ts`:

```ts
// Every Etsy DOM selector lives here. Readers return null/empty on failure and never throw.

export type PageKind = 'listing' | 'shop' | 'other';

const LOCALE = '(?:/[a-z]{2}(?:-[a-z]{2})?)?';
const LISTING_RE = new RegExp(`^${LOCALE}/listing/(\\d+)`);
const SHOP_RE = new RegExp(`^${LOCALE}/shop/([^/?#]+)`);

function path(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

export function pageKind(url: string): PageKind {
  const p = path(url);
  if (LISTING_RE.test(p)) return 'listing';
  if (SHOP_RE.test(p)) return 'shop';
  return 'other';
}

export function listingIdFromUrl(url: string): string | null {
  return LISTING_RE.exec(path(url))?.[1] ?? null;
}

export function shopNameFromUrl(url: string): string | null {
  const m = SHOP_RE.exec(path(url));
  return m ? decodeURIComponent(m[1]) : null;
}

export interface Card { id: string; el: HTMLElement; mount: HTMLElement }

export function findCards(root: ParentNode): Card[] {
  const out: Card[] = [];
  root.querySelectorAll<HTMLElement>('div.v2-listing-card[data-listing-id]').forEach((el) => {
    const id = el.dataset.listingId ?? '';
    if (!/^\d+$/.test(id)) return;
    const mount = el.querySelector<HTMLElement>('.v2-listing-card__info') ?? el;
    out.push({ id, el, mount });
  });
  return out;
}

export interface Badges { bestseller: boolean; popularNow: boolean; etsyPick: boolean; freeShipping: boolean }

export function readBadges(el: Element): Badges {
  const t = (el.textContent ?? '').toLowerCase().replace(/\s+/g, ' ');
  return {
    bestseller: t.includes('bestseller'),
    popularNow: t.includes('popular now'),
    etsyPick: /etsy[’']s pick/.test(t),
    freeShipping: t.includes('free shipping'),
  };
}

export function listingImageUrls(doc: Document): string[] {
  const urls = [...doc.querySelectorAll('li[data-palette-listing-image] img[data-src-zoom-image]')]
    .map((img) => img.getAttribute('data-src-zoom-image'))
    .filter((u): u is string => !!u);
  return [...new Set(urls)];
}

export function listingShopName(doc: Document): string | null {
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = JSON.parse(s.textContent ?? '');
      if (data?.['@type'] === 'Product' && typeof data.brand?.name === 'string') return data.brand.name;
    } catch {
      // ignore malformed JSON-LD
    }
  }
  const a = doc.querySelector<HTMLAnchorElement>('#listing-page-cart a[href*="/shop/"]');
  return a ? shopNameFromUrl(new URL(a.getAttribute('href') ?? '', 'https://www.etsy.com').href) : null;
}

export function shopIdFromPage(doc: Document): string | null {
  const id = doc.querySelector('[data-shop-id]')?.getAttribute('data-shop-id') ?? null;
  return id && /^\d+$/.test(id) ? id : null;
}
```

- [ ] **Step 4: Run tests**

Run: `cd extension && npm test && npx tsc --noEmit`
Expected: PASS. If happy-dom's `document.write` is not supported, replace `load` with `document.documentElement.innerHTML = fixture(name)`.

- [ ] **Step 5: Commit**

```bash
git add extension/lib/etsy-dom.ts extension/tests/etsy-dom.test.ts extension/tests/fixtures
git commit -m "feat(extension): Etsy DOM readers tested on captured search/listing/shop pages"
```

---

### Task 9: Batcher, cache, API client, background handler

**Files:**
- Create: `extension/lib/batcher.ts`, `extension/lib/cache.ts`, `extension/lib/api.ts`, `extension/lib/messages.ts`, `extension/lib/handler.ts`, `extension/entrypoints/background.ts`
- Test: `extension/tests/batcher.test.ts`, `extension/tests/handler.test.ts`

**Interfaces:**
- Produces:
  - `class Batcher(flush: (ids: string[]) => void, delayMs = 300, max = 100)` with `.add(ids)` and `.forget(ids)`. Ids are deduplicated across calls until forgotten.
  - `interface KV { get(keys: string[]): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void>; remove(keys: string[]): Promise<void>; clear(): Promise<void> }`
  - `TTL_MS`, `readCache<T>(kv, keys, now) -> {fresh: Record<string, T>, stale: Record<string, {at: number; value: T}>}`, `writeCache(kv, items, now)`
  - `class RadarApi(s: {radarUrl, user, password}, fetchImpl = fetch)` with `listings(ids)`, `history(id)`, `shop(name)`, `track(kind, id, on)`, `tracked()`, `status()`, each returning `Promise<Result<…>>`
  - `type Request` (message union) and `send<T>(req): Promise<Result<T>>` in `lib/messages.ts`
  - `makeHandler(deps: {kv: KV; api: () => Promise<RadarApi>; fetchImpl: typeof fetch; now: () => number}) => (req: Request) => Promise<Result<unknown>>`

Cache keys: `l:<listingId>`, which stores a `ListingStats`; and `meta:quota`, which stores `{quota_low}`.

- [ ] **Step 1: Failing tests.**

`extension/tests/batcher.test.ts`:
```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Batcher } from '../lib/batcher';

describe('Batcher', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('flushes after the delay, deduplicated', () => {
    const calls: string[][] = [];
    const b = new Batcher((ids) => calls.push(ids));
    b.add(['1', '2']);
    b.add(['2', '3']);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(calls).toEqual([['1', '2', '3']]);
    b.add(['1']);
    vi.advanceTimersByTime(300);
    expect(calls).toHaveLength(1);
  });

  it('flushes immediately at max and forget allows a re-add', () => {
    const calls: string[][] = [];
    const b = new Batcher((ids) => calls.push(ids), 300, 2);
    b.add(['1', '2', '3']);
    expect(calls).toEqual([['1', '2']]);
    vi.advanceTimersByTime(300);
    expect(calls).toEqual([['1', '2'], ['3']]);
    b.forget(['1']);
    b.add(['1']);
    vi.advanceTimersByTime(300);
    expect(calls[2]).toEqual(['1']);
  });
});
```

`extension/tests/handler.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import { RadarApi } from '../lib/api';
import type { KV } from '../lib/cache';
import { makeHandler } from '../lib/handler';
import type { ListingStats } from '../lib/types';

function memKV(): KV & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return {
    data,
    async get(keys) { return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])); },
    async set(items) { Object.assign(data, items); },
    async remove(keys) { for (const k of keys) delete data[k]; },
    async clear() { for (const k of Object.keys(data)) delete data[k]; },
  };
}

const stat = (id: string): ListingStats => ({
  listing_id: id, title: 't', price: null, currency: null, views: 1, favorites: 1, age_days: 1, views_per_day: 1,
  d1_views: null, d7_views: null, d1_favorites: null, d7_favorites: null, tags: [], shop: null, tracked: false,
  source: 'db', updated_at: null,
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('handler', () => {
  it('fetches only uncached ids, sends Basic auth and caches results', async () => {
    const kv = memKV();
    const fetchImpl = vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
      json({ listings: [stat('2')], quota_low: false, live_error: null }));
    let now = 1_000;
    const api = new RadarApi({ radarUrl: 'https://r.example/', user: 'radar', password: 'pw' }, fetchImpl as typeof fetch);
    const handle = makeHandler({ kv, api: async () => api, fetchImpl: fetchImpl as typeof fetch, now: () => now });
    await kv.set({ 'l:1': { at: now, value: stat('1') } });

    const res = await handle({ type: 'listings', ids: ['1', '2'] });
    expect(res.ok && (res.data as { listings: ListingStats[] }).listings.map((l) => l.listing_id)).toEqual(['1', '2']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe('https://r.example/api/ext/listings?ids=2');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Basic ' + btoa('radar:pw'));
    expect(kv.data['l:2']).toBeTruthy();

    now += 7 * 3_600_000;  // cache expired: refetch both
    await handle({ type: 'listings', ids: ['1', '2'] });
    expect(String(fetchImpl.mock.calls[1][0])).toBe('https://r.example/api/ext/listings?ids=1,2');
  });

  it('maps 401 to auth and serves stale data when offline', async () => {
    const kv = memKV();
    const now = 100_000_000;
    await kv.set({ 'l:1': { at: now - 8 * 3_600_000, value: stat('1') } });
    const unauthorized = vi.fn(async () => json({}, 401));
    const api401 = new RadarApi({ radarUrl: 'https://r', user: 'u', password: 'p' }, unauthorized as typeof fetch);
    const h401 = makeHandler({ kv, api: async () => api401, fetchImpl: unauthorized as typeof fetch, now: () => now });
    const r1 = await h401({ type: 'listings', ids: ['1'] });
    expect(r1.ok).toBe(false);
    expect(!r1.ok && r1.error.kind).toBe('auth');

    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    const apiOff = new RadarApi({ radarUrl: 'https://r', user: 'u', password: 'p' }, offline as typeof fetch);
    const hOff = makeHandler({ kv, api: async () => apiOff, fetchImpl: offline as typeof fetch, now: () => now });
    const r2 = await hOff({ type: 'listings', ids: ['1'] });
    expect(r2.ok && r2.stale).toBe(true);
  });

  it('track invalidates the cached listing and passes the 422 message', async () => {
    const kv = memKV();
    await kv.set({ 'l:9': { at: 1, value: stat('9') } });
    const fetchImpl = vi.fn(async () => json({ detail: 'Ngoài phạm vi Radar' }, 422));
    const api = new RadarApi({ radarUrl: 'https://r', user: 'u', password: '' }, fetchImpl as typeof fetch);
    const handle = makeHandler({ kv, api: async () => api, fetchImpl: fetchImpl as typeof fetch, now: () => 2 });
    const res = await handle({ type: 'track', kind: 'listings', id: '9', on: true });
    expect(!res.ok && res.error).toEqual({ kind: 'scope', message: 'Ngoài phạm vi Radar' });
    expect(kv.data['l:9']).toBeUndefined();
    expect((fetchImpl.mock.calls[0] as unknown[])[1]).toMatchObject({ method: 'POST' });
  });
});
```

Run: `cd extension && npm test`
Expected: FAIL (modules missing).

- [ ] **Step 2: Implement** `extension/lib/batcher.ts`:

```ts
export class Batcher {
  private pending: string[] = [];
  private seen = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private flushFn: (ids: string[]) => void, private delayMs = 300, private max = 100) {}

  add(ids: string[]): void {
    for (const id of ids) {
      if (this.seen.has(id)) continue;
      this.seen.add(id);
      this.pending.push(id);
      if (this.pending.length >= this.max) this.flush();
    }
    if (this.pending.length && this.timer === null) this.timer = setTimeout(() => this.flush(), this.delayMs);
  }

  forget(ids: string[]): void {
    for (const id of ids) this.seen.delete(id);
  }

  private flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    while (this.pending.length) this.flushFn(this.pending.splice(0, this.max));
  }
}
```

Note: `add(['1','2','3'])` with `max=2` flushes `['1','2']` inside the loop. It then schedules `['3']` on the timer, which matches the test.

`extension/lib/cache.ts`:
```ts
export interface KV {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
  clear(): Promise<void>;
}

export const TTL_MS = 6 * 3600 * 1000;
interface Entry<T> { at: number; value: T }

export async function readCache<T>(kv: KV, keys: string[], now: number, ttl = TTL_MS) {
  const raw = await kv.get(keys);
  const fresh: Record<string, T> = {};
  const stale: Record<string, Entry<T>> = {};
  for (const [k, v] of Object.entries(raw)) {
    const e = v as Entry<T>;
    if (!e || typeof e.at !== 'number') continue;
    if (now - e.at <= ttl) fresh[k] = e.value;
    else stale[k] = e;
  }
  return { fresh, stale };
}

export async function writeCache<T>(kv: KV, items: Record<string, T>, now: number): Promise<void> {
  await kv.set(Object.fromEntries(Object.entries(items).map(([k, value]) => [k, { at: now, value }])));
}
```

`extension/lib/api.ts`:
```ts
import type {
  HistoryPoint, ListingsResponse, Result, Settings, ShopDetail, StatusResponse, TrackedItem,
} from './types';

type Conn = Pick<Settings, 'radarUrl' | 'user' | 'password'>;

export class RadarApi {
  constructor(private conn: Conn, private fetchImpl: typeof fetch = fetch) {}

  private async req<T>(path: string, method = 'GET'): Promise<Result<T>> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (this.conn.password) headers.Authorization = 'Basic ' + btoa(`${this.conn.user}:${this.conn.password}`);
    let res: Response;
    try {
      res = await this.fetchImpl(this.conn.radarUrl.replace(/\/+$/, '') + path, { method, headers });
    } catch {
      return { ok: false, error: { kind: 'offline', message: 'Không kết nối được Radar' } };
    }
    if (res.status === 401) return { ok: false, error: { kind: 'auth', message: 'Sai user/mật khẩu Radar' } };
    if (!res.ok) {
      let message = `Lỗi ${res.status}`;
      try {
        const body = await res.json();
        if (typeof body?.detail === 'string') message = body.detail;
      } catch {
        // not JSON
      }
      return { ok: false, error: { kind: res.status === 422 ? 'scope' : 'error', message } };
    }
    return { ok: true, data: (await res.json()) as T };
  }

  listings(ids: string[]) { return this.req<ListingsResponse>(`/api/ext/listings?ids=${ids.join(',')}`); }
  history(id: string) { return this.req<HistoryPoint[]>(`/api/ext/listings/${id}/history`); }
  shop(name: string) { return this.req<ShopDetail>(`/api/ext/shops/by-name/${encodeURIComponent(name)}`); }
  track(kind: 'listings' | 'shops', id: string, on: boolean) {
    return this.req<{ tracked: boolean }>(`/api/ext/track/${kind}/${id}`, on ? 'POST' : 'DELETE');
  }
  tracked() { return this.req<TrackedItem[]>('/api/ext/tracked?limit=10'); }
  status() { return this.req<StatusResponse>('/api/ext/status'); }
}
```

`extension/lib/messages.ts`:
```ts
import { browser } from 'wxt/browser';
import type { Result } from './types';

export type Request =
  | { type: 'listings'; ids: string[] }
  | { type: 'history'; id: string }
  | { type: 'shop'; name: string }
  | { type: 'track'; kind: 'listings' | 'shops'; id: string; on: boolean }
  | { type: 'tracked' }
  | { type: 'status' }
  | { type: 'zip'; urls: string[] }
  | { type: 'clearCache' };

export function send<T>(req: Request): Promise<Result<T>> {
  return browser.runtime.sendMessage(req) as Promise<Result<T>>;
}
```

`extension/lib/handler.ts`:
```ts
import JSZip from 'jszip';
import type { RadarApi } from './api';
import { readCache, writeCache, type KV } from './cache';
import type { Request } from './messages';
import type { ListingStats, ListingsResponse, Result } from './types';

interface Deps { kv: KV; api: () => Promise<RadarApi>; fetchImpl: typeof fetch; now: () => number }

const key = (id: string) => `l:${id}`;

export function makeHandler(deps: Deps) {
  async function listings(ids: string[]): Promise<Result<ListingsResponse>> {
    const now = deps.now();
    const { fresh, stale } = await readCache<ListingStats>(deps.kv, ids.map(key), now);
    const missing = ids.filter((id) => !(key(id) in fresh));
    let quotaLow = false;
    let liveError: string | null = null;
    const got: Record<string, ListingStats> = {};
    for (const id of ids) if (fresh[key(id)]) got[id] = fresh[key(id)];
    if (missing.length) {
      const res = await (await deps.api()).listings(missing);
      if (!res.ok) {
        const staleHits = missing.filter((id) => stale[key(id)]);
        if (res.error.kind === 'offline' && (staleHits.length || Object.keys(got).length)) {
          for (const id of staleHits) got[id] = stale[key(id)].value;
          const oldest = Math.min(...staleHits.map((id) => stale[key(id)].at), now);
          return { ok: true, stale: true, cachedAt: oldest,
            data: { listings: ids.filter((id) => got[id]).map((id) => got[id]), quota_low: false, live_error: null } };
        }
        return res;
      }
      quotaLow = res.data.quota_low;
      liveError = res.data.live_error;
      const toCache: Record<string, ListingStats> = {};
      for (const l of res.data.listings) {
        got[l.listing_id] = l;
        if (l.source !== null) toCache[key(l.listing_id)] = l;
      }
      await writeCache(deps.kv, toCache, now);
    }
    return { ok: true, data: { listings: ids.filter((id) => got[id]).map((id) => got[id]), quota_low: quotaLow, live_error: liveError } };
  }

  async function zip(urls: string[]): Promise<Result<string>> {
    const z = new JSZip();
    let i = 0;
    for (const url of urls) {
      try {
        const res = await deps.fetchImpl(url);
        if (res.ok) z.file(`image-${++i}.jpg`, await res.arrayBuffer());
      } catch {
        // skip an image that fails
      }
    }
    if (i === 0) return { ok: false, error: { kind: 'error', message: 'Không tải được ảnh nào' } };
    return { ok: true, data: await z.generateAsync({ type: 'base64' }) };
  }

  return async function handle(req: Request): Promise<Result<unknown>> {
    const api = () => deps.api();
    switch (req.type) {
      case 'listings': return listings(req.ids);
      case 'history': return (await api()).history(req.id);
      case 'shop': return (await api()).shop(req.name);
      case 'track': {
        if (req.kind === 'listings') await deps.kv.remove([key(req.id)]);
        return (await api()).track(req.kind, req.id, req.on);
      }
      case 'tracked': return (await api()).tracked();
      case 'status': return (await api()).status();
      case 'zip': return zip(req.urls);
      case 'clearCache':
        await deps.kv.clear();
        return { ok: true, data: null };
    }
  };
}
```


`extension/entrypoints/background.ts`:
```ts
import { browser } from 'wxt/browser';
import { RadarApi } from '@/lib/api';
import type { KV } from '@/lib/cache';
import { makeHandler } from '@/lib/handler';
import type { Request } from '@/lib/messages';
import { loadSettings } from '@/lib/settings';

// Cache entries live in storage.local under the "l:" prefix; clear() removes only those, so settings survive.
const cacheKV: KV = {
  get: (keys) => browser.storage.local.get(keys) as Promise<Record<string, unknown>>,
  set: (items) => browser.storage.local.set(items),
  remove: (keys) => browser.storage.local.remove(keys),
  async clear() {
    const all = await browser.storage.local.get(null);
    await browser.storage.local.remove(Object.keys(all).filter((k) => k.startsWith('l:')));
  },
};

export default defineBackground(() => {
  const handle = makeHandler({
    kv: cacheKV,
    api: async () => new RadarApi(await loadSettings()),
    fetchImpl: (...args) => fetch(...args),
    now: () => Date.now(),
  });
  browser.runtime.onMessage.addListener((req: Request, _sender, sendResponse) => {
    handle(req).then(sendResponse, (e) => sendResponse({ ok: false, error: { kind: 'error', message: String(e) } }));
    return true; // keep the channel open for the async answer
  });
});
```


- [ ] **Step 3: Run tests and type check**

Run: `cd extension && npm test && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add extension/lib extension/entrypoints/background.ts extension/tests
git commit -m "feat(extension): background handler with batching, 6h cache, Radar API client, image zip"
```

---

### Task 10: Content script: stats bars and highlights

**Files:**
- Create: `extension/entrypoints/etsy.content/index.tsx`, `extension/entrypoints/etsy.content/store.ts`, `extension/entrypoints/etsy.content/StatsBar.tsx`, `extension/entrypoints/etsy.content/shadow.tsx`, `extension/entrypoints/etsy.content/style.css`

**Interfaces:**
- Consumes: `findCards`, `readBadges` (Task 8); `Batcher`, `send` (Task 9); `matchingRules` (Task 7); `compact`, `perDay`, `signed` (Task 6); `loadSettings`, `onSettingsChanged`.
- Produces:
  - `store.ts`: `store.get(id): ListingStats | undefined`, `store.subscribe(cb): () => void`, `store.setMany(list: ListingStats[])`, `store.error: ApiError | null`, `store.quotaLow: boolean`, `store.settings: Settings`, `store.setSettings(s)`, `store.openPanel(id: string | null)`, `store.panelListingId: string | null`, `useStore<T>(select: () => T): T`
  - `mountShadow(host: HTMLElement, node: ReactNode): void`

- [ ] **Step 1: Store** `extension/entrypoints/etsy.content/store.ts`:

```ts
import { useSyncExternalStore } from 'react';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import type { ApiError, ListingStats, Settings } from '@/lib/types';

const listings = new Map<string, ListingStats>();
const subs = new Set<() => void>();
let version = 0;
const emit = () => { version++; subs.forEach((cb) => cb()); };

export const store = {
  error: null as ApiError | null,
  quotaLow: false,
  staleAt: null as number | null,
  settings: DEFAULT_SETTINGS as Settings,
  panelListingId: null as string | null,
  get: (id: string) => listings.get(id),
  setMany(list: ListingStats[]) { for (const l of list) listings.set(l.listing_id, l); emit(); },
  setError(e: ApiError | null) { store.error = e; emit(); },
  setQuotaLow(v: boolean) { store.quotaLow = v; emit(); },
  setStaleAt(v: number | null) { store.staleAt = v; emit(); },
  setSettings(s: Settings) { store.settings = s; emit(); },
  openPanel(id: string | null) { store.panelListingId = id; emit(); },
  patch(id: string, p: Partial<ListingStats>) { const l = listings.get(id); if (l) { listings.set(id, { ...l, ...p }); emit(); } },
  subscribe(cb: () => void) { subs.add(cb); return () => { subs.delete(cb); }; },
};

export function useStore<T>(select: () => T): T {
  useSyncExternalStore(store.subscribe, () => version);
  return select();
}
```

- [ ] **Step 2: Shadow mount helper** `extension/entrypoints/etsy.content/shadow.tsx`:

```tsx
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import css from './style.css?inline';

export function mountShadow(host: HTMLElement, node: ReactNode): void {
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  const div = document.createElement('div');
  root.append(style, div);
  createRoot(div).render(node);
}
```

- [ ] **Step 3: Styles** `extension/entrypoints/etsy.content/style.css`:

```css
:host { all: initial; }
* { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.bar { margin-top: 4px; padding: 4px 6px; border-radius: 6px; background: #f6f7f9; color: #222; font-size: 12px;
  line-height: 1.5; cursor: pointer; display: flex; flex-wrap: wrap; gap: 2px 8px; }
.bar:hover { background: #eceff3; }
.bar .muted { color: #777; }
.bar .warn { color: #b54708; }
.dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #2f9e44; margin-right: 4px; }
.rule { color: #fff; border-radius: 4px; padding: 0 5px; font-weight: 600; }
.panel { position: fixed; top: 80px; right: 12px; width: 340px; max-height: calc(100vh - 100px); overflow: auto;
  background: #fff; color: #222; border: 1px solid #dde1e6; border-radius: 10px; box-shadow: 0 6px 24px rgba(0,0,0,.15);
  font-size: 13px; z-index: 2147483000; padding: 12px; }
.panel h3 { margin: 0 0 8px; font-size: 14px; }
.panel .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 12px; margin-bottom: 10px; }
.panel .k { color: #777; font-size: 11px; }
.panel .v { font-weight: 600; }
.panel button { font: inherit; border: 1px solid #c9ced6; background: #fff; border-radius: 6px; padding: 4px 8px; cursor: pointer; }
.panel button.primary { background: #222; color: #fff; border-color: #222; }
.panel .row { display: flex; gap: 6px; flex-wrap: wrap; margin: 8px 0; }
.tag { border: 1px solid #dde1e6; border-radius: 12px; padding: 2px 8px; cursor: pointer; font-size: 12px; background: #fafbfc; }
.tag.copied { background: #d3f9d8; }
.tab { position: fixed; top: 120px; right: 0; z-index: 2147483000; background: #222; color: #fff; padding: 8px 6px;
  border-radius: 8px 0 0 8px; cursor: pointer; writing-mode: vertical-rl; font-size: 12px; }
.close { float: right; border: none !important; font-size: 16px !important; }
.note { color: #777; font-size: 11px; margin-top: 6px; }
.error { color: #c92a2a; }
```

- [ ] **Step 4: Stats bar** `extension/entrypoints/etsy.content/StatsBar.tsx`:

```tsx
import { useEffect } from 'react';
import { matchingRules } from '@/lib/highlight';
import { compact, perDay, signed } from '@/lib/format';
import { store, useStore } from './store';

export function StatsBar({ id, card }: { id: string; card: HTMLElement }) {
  const l = useStore(() => store.get(id));
  const error = useStore(() => store.error);
  const rules = useStore(() => store.settings.rules);
  const matched = l ? matchingRules(l, rules) : [];

  useEffect(() => {
    card.style.outline = matched.length ? `3px solid ${matched[0].color}` : '';
    card.style.outlineOffset = matched.length ? '2px' : '';
  }, [card, matched.map((r) => r.id).join(',')]);

  if (!l) {
    if (error?.kind === 'auth') return <div className="bar warn">⚠ Chưa kết nối Radar (mở Tùy chọn)</div>;
    return <div className="bar muted">…</div>;
  }
  if (l.source === null) return <div className="bar muted">Radar: không có số liệu</div>;
  const open = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); store.openPanel(id); };
  return (
    <div className="bar" onClick={open} title="Mở bảng chi tiết">
      {matched.map((r) => <span key={r.id} className="rule" style={{ background: r.color }}>{r.name}</span>)}
      <span>{l.tracked && <span className="dot" />}👁 {compact(l.views)}</span>
      <span>{perDay(l.views_per_day)}</span>
      <span>❤ {compact(l.favorites)}</span>
      <span>🕒 {l.age_days == null ? '—' : `${l.age_days} ngày`}</span>
      {l.d7_views != null && <span>Δ7n {signed(l.d7_views)}</span>}
      {l.shop?.sold_per_day_7d != null && <span>🏪 ~{l.shop.sold_per_day_7d} bán/ngày (ước tính)</span>}
    </div>
  );
}
```

- [ ] **Step 5: Content script entry** `extension/entrypoints/etsy.content/index.tsx`. The panel import is added in Task 11; for now the file decorates cards only:

```tsx
import { Batcher } from '@/lib/batcher';
import { findCards } from '@/lib/etsy-dom';
import { send } from '@/lib/messages';
import { loadSettings, onSettingsChanged } from '@/lib/settings';
import type { ListingsResponse } from '@/lib/types';
import { mountShadow } from './shadow';
import { StatsBar } from './StatsBar';
import { store } from './store';

const DONE = 'data-radar-done';

export default defineContentScript({
  matches: ['https://www.etsy.com/*'],
  runAt: 'document_idle',
  async main() {
    const settings = await loadSettings();
    store.setSettings(settings);
    onSettingsChanged((s) => store.setSettings(s));
    if (!settings.enabled) return;

    const batcher = new Batcher(async (ids) => {
      const res = await send<ListingsResponse>({ type: 'listings', ids });
      if (!res.ok) {
        store.setError(res.error);
        batcher.forget(ids); // retry on the next scan
        return;
      }
      store.setError(null);
      store.setQuotaLow(res.data.quota_low);
      store.setStaleAt(res.stale ? res.cachedAt ?? null : null);
      store.setMany(res.data.listings);
    });

    const scan = () => {
      if (!store.settings.showCards) return;
      const cards = findCards(document).filter((c) => !c.el.hasAttribute(DONE));
      for (const c of cards) {
        c.el.setAttribute(DONE, '');
        const host = document.createElement('div');
        c.mount.appendChild(host);
        mountShadow(host, <StatsBar id={c.id} card={c.el} />);
      }
      batcher.add(cards.map((c) => c.id));
    };

    scan();
    let pending: ReturnType<typeof setTimeout> | null = null;
    new MutationObserver(() => {
      if (pending) return;
      pending = setTimeout(() => { pending = null; scan(); }, 200);
    }).observe(document.body, { childList: true, subtree: true });
  },
});
```

- [ ] **Step 6: Build and type check**

Run: `cd extension && npx tsc --noEmit && npm test && npx wxt build`
Expected: no errors, and `.output/chrome-mv3/manifest.json` exists, with a content script matching `https://www.etsy.com/*`.

Check it: `cat extension/.output/chrome-mv3/manifest.json`

- [ ] **Step 7: Commit**

```bash
git add extension/entrypoints/etsy.content
git commit -m "feat(extension): stats bar and highlight on every Etsy listing card"
```

---

### Task 11: Side panel (listing and shop)

**Files:**
- Create: `extension/entrypoints/etsy.content/Panel.tsx`, `extension/entrypoints/etsy.content/ListingPanel.tsx`, `extension/entrypoints/etsy.content/ShopPanel.tsx`
- Modify: `extension/entrypoints/etsy.content/index.tsx`

**Interfaces:**
- Consumes:
  - `store` (Task 10);
  - `send` with `history`, `shop`, `track` and `zip`;
  - `listingIdFromUrl`, `shopNameFromUrl`, `pageKind`, `listingImageUrls`, `listingShopName`, `readBadges`;
  - `saveSettings`.
- Produces: `<Panel />`, mounted once per page into a body-level shadow host.

- [ ] **Step 1: Listing panel** `extension/entrypoints/etsy.content/ListingPanel.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { listingImageUrls } from '@/lib/etsy-dom';
import { compact, perDay, signed } from '@/lib/format';
import { send } from '@/lib/messages';
import type { HistoryPoint, ListingsResponse } from '@/lib/types';
import { store, useStore } from './store';

export function ListingPanel({ id, onListingPage }: { id: string; onListingPage: boolean }) {
  const l = useStore(() => store.get(id));
  const radarUrl = useStore(() => store.settings.radarUrl);
  const [history, setHistory] = useState<HistoryPoint[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!store.get(id)) {
      send<ListingsResponse>({ type: 'listings', ids: [id] }).then((r) => r.ok && store.setMany(r.data.listings));
    }
    send<HistoryPoint[]>({ type: 'history', id }).then((r) => setHistory(r.ok ? r.data : []));
  }, [id]);

  if (!l) return <div className="note">Đang tải…</div>;

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(null), 1200);
  };

  const toggleTrack = async () => {
    setBusy(true);
    setMsg(null);
    const r = await send<{ tracked: boolean }>({ type: 'track', kind: 'listings', id, on: !l.tracked });
    setBusy(false);
    if (r.ok) store.patch(id, { tracked: r.data.tracked });
    else setMsg(r.error.message);
  };

  const downloadZip = async () => {
    setBusy(true);
    const r = await send<string>({ type: 'zip', urls: listingImageUrls(document) });
    setBusy(false);
    if (!r.ok) return setMsg(r.error.message);
    const a = document.createElement('a');
    a.href = `data:application/zip;base64,${r.data}`;
    a.download = `listing-${id}-images.zip`;
    a.click();
  };

  return (
    <div>
      <h3>{l.title ?? `Listing ${id}`}</h3>
      <div className="grid">
        <div><div className="k">Views</div><div className="v">{compact(l.views)}</div></div>
        <div><div className="k">Views/ngày (TB)</div><div className="v">{perDay(l.views_per_day)}</div></div>
        <div><div className="k">Favorites</div><div className="v">{compact(l.favorites)}</div></div>
        <div><div className="k">Tuổi</div><div className="v">{l.age_days == null ? '—' : `${l.age_days} ngày`}</div></div>
        <div><div className="k">Δ views 1 / 7 ngày</div><div className="v">{signed(l.d1_views)} / {signed(l.d7_views)}</div></div>
        <div><div className="k">Δ fav 1 / 7 ngày</div><div className="v">{signed(l.d1_favorites)} / {signed(l.d7_favorites)}</div></div>
        <div><div className="k">Giá</div><div className="v">{l.price == null ? '—' : `${l.price} ${l.currency ?? ''}`}</div></div>
        <div><div className="k">Shop bán/ngày (ước tính)</div><div className="v">{l.shop?.sold_per_day_7d ?? '—'}</div></div>
      </div>
      {history && history.length > 1 && (
        <LineChart width={312} height={140} data={history}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 10 }} />
          <YAxis yAxisId="v" tick={{ fontSize: 10 }} width={40} />
          <YAxis yAxisId="f" orientation="right" tick={{ fontSize: 10 }} width={30} />
          <Tooltip />
          <Line yAxisId="v" dataKey="views" name="Views" stroke="#1c7ed6" dot={false} />
          <Line yAxisId="f" dataKey="favorites" name="Favorites" stroke="#e8590c" dot={false} />
        </LineChart>
      )}
      {history && history.length <= 1 && <div className="note">Chưa có lịch sử. Bấm Theo dõi để Radar ghi lại hằng ngày.</div>}
      <div className="row">
        {l.tags.map((t) => (
          <span key={t} className={`tag ${copied === t ? 'copied' : ''}`} onClick={() => copy(t)}>{t}</span>
        ))}
      </div>
      <div className="row">
        {l.tags.length > 0 && <button onClick={() => copy(l.tags.join(', '))}>Copy tất cả tags</button>}
        <button className="primary" disabled={busy} onClick={toggleTrack}>{l.tracked ? 'Bỏ theo dõi' : 'Theo dõi'}</button>
        {onListingPage && <button disabled={busy} onClick={downloadZip}>Tải ảnh (.zip)</button>}
        {l.shop?.id != null && <a href={`${radarUrl.replace(/\/+$/, '')}/shops/${l.shop.id}`} target="_blank" rel="noreferrer"><button>Shop trong Radar</button></a>}
      </div>
      {msg && <div className="note error">{msg}</div>}
      <div className="note">Nguồn: {l.source === 'db' ? 'Radar' : l.source === 'cache' ? 'Etsy (bộ nhớ đệm)' : 'Etsy (trực tiếp)'}. Không có số bán theo listing (Etsy không cung cấp).</div>
    </div>
  );
}
```

- [ ] **Step 2: Shop panel** `extension/entrypoints/etsy.content/ShopPanel.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts';
import { compact } from '@/lib/format';
import { send } from '@/lib/messages';
import type { ApiError, ShopDetail } from '@/lib/types';
import { store, useStore } from './store';

export function ShopPanel({ name }: { name: string }) {
  const radarUrl = useStore(() => store.settings.radarUrl);
  const [shop, setShop] = useState<ShopDetail | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    send<ShopDetail>({ type: 'shop', name }).then((r) => (r.ok ? setShop(r.data) : setError(r.error)));
  }, [name]);

  if (error) return <div className="note error">{error.message}</div>;
  if (!shop) return <div className="note">Đang tải…</div>;

  const toggle = async () => {
    setBusy(true);
    const r = await send<{ tracked: boolean }>({ type: 'track', kind: 'shops', id: String(shop.id), on: !shop.tracked });
    setBusy(false);
    if (r.ok) setShop({ ...shop, tracked: r.data.tracked });
    else setError(r.error);
  };

  return (
    <div>
      <h3>🏪 {shop.name}</h3>
      <div className="grid">
        <div><div className="k">Tổng đã bán</div><div className="v">{compact(shop.sold_count)}</div></div>
        <div><div className="k">Bán/ngày 7 ngày (ước tính)</div><div className="v">{shop.sold_per_day_7d ?? '—'}</div></div>
      </div>
      {shop.history.length > 1 ? (
        <LineChart width={312} height={140} data={shop.history}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 10 }} />
          <YAxis tick={{ fontSize: 10 }} width={48} domain={['dataMin', 'dataMax']} />
          <Tooltip />
          <Line dataKey="sold_count" name="Đã bán" stroke="#2f9e44" dot={false} />
        </LineChart>
      ) : (
        <div className="note">Chưa có lịch sử. Bấm Theo dõi shop để Radar ghi lại hằng ngày.</div>
      )}
      <div className="row">
        <button className="primary" disabled={busy} onClick={toggle}>{shop.tracked ? 'Bỏ theo dõi shop' : 'Theo dõi shop'}</button>
        {shop.source === 'db' && <a href={`${radarUrl.replace(/\/+$/, '')}/shops/${shop.id}`} target="_blank" rel="noreferrer"><button>Mở trong Radar</button></a>}
      </div>
      {shop.quota_low && <div className="note">Hết quota Etsy hôm nay: chỉ hiện số liệu đã có.</div>}
    </div>
  );
}
```

- [ ] **Step 3: Panel shell** `extension/entrypoints/etsy.content/Panel.tsx`:

```tsx
import { listingIdFromUrl, pageKind, shopNameFromUrl } from '@/lib/etsy-dom';
import { ago } from '@/lib/format';
import { saveSettings } from '@/lib/settings';
import { ListingPanel } from './ListingPanel';
import { ShopPanel } from './ShopPanel';
import { store, useStore } from './store';

export function Panel() {
  const open = useStore(() => store.settings.panelOpen);
  const picked = useStore(() => store.panelListingId);
  const quotaLow = useStore(() => store.quotaLow);
  const staleAt = useStore(() => store.staleAt);
  const error = useStore(() => store.error);
  const kind = pageKind(location.href);
  const pageListing = kind === 'listing' ? listingIdFromUrl(location.href) : null;
  const shopName = kind === 'shop' ? shopNameFromUrl(location.href) : null;
  const listingId = picked ?? pageListing;

  if (!listingId && !shopName) return null;
  const setOpen = (v: boolean) => {
    store.setSettings({ ...store.settings, panelOpen: v });
    void saveSettings({ panelOpen: v });
  };
  if (!open && !picked) return <div className="tab" onClick={() => setOpen(true)}>POD Radar</div>;

  return (
    <div className="panel">
      <button className="close" onClick={() => (picked ? store.openPanel(null) : setOpen(false))}>×</button>
      {error?.kind === 'auth' && <div className="note error">⚠ Chưa kết nối Radar: mở Tùy chọn của extension để nhập mật khẩu.</div>}
      {listingId ? <ListingPanel id={listingId} onListingPage={listingId === pageListing} /> : <ShopPanel name={shopName!} />}
      {quotaLow && <div className="note">Hết quota Etsy hôm nay: chỉ hiện số liệu đã có.</div>}
      {staleAt && <div className="note">Mất kết nối Radar: số liệu cập nhật {ago(staleAt)}.</div>}
    </div>
  );
}
```

- [ ] **Step 4: Mount the panel.** In `extension/entrypoints/etsy.content/index.tsx`, add `import { Panel } from './Panel';`. Then insert this after `if (!settings.enabled) return;`:

```tsx
    if (settings.showPanel) {
      const host = document.createElement('div');
      host.id = 'pod-radar-panel';
      document.body.appendChild(host);
      mountShadow(host, <Panel />);
    }
```

- [ ] **Step 5: Type check, test, build**

Run: `cd extension && npx tsc --noEmit && npm test && npx wxt build`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add extension/entrypoints/etsy.content
git commit -m "feat(extension): side panel for listings and shops with history charts, tags, tracking, image zip"
```

---

### Task 12: Popup and Options

**Files:**
- Create:
  - `extension/entrypoints/popup/index.html`, `extension/entrypoints/popup/main.tsx`, `extension/entrypoints/popup/App.tsx`
  - `extension/entrypoints/options/index.html`, `extension/entrypoints/options/main.tsx`, `extension/entrypoints/options/App.tsx`, `extension/entrypoints/options/RuleEditor.tsx`
  - `extension/entrypoints/pages.css`

**Interfaces:**
- Consumes: `send` with `status`, `tracked` and `clearCache`; `loadSettings`, `saveSettings`; `METRIC_LABELS`, `DEFAULT_RULES`; the `RuleSet` type.

- [ ] **Step 1: Shared page CSS** `extension/entrypoints/pages.css`:

```css
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 13px; color: #222; margin: 0; }
.wrap { padding: 12px; }
h1 { font-size: 15px; margin: 0 0 10px; }
h2 { font-size: 13px; margin: 16px 0 6px; }
label { display: block; margin: 6px 0; }
input[type=text], input[type=password], input[type=url], input[type=number], select { font: inherit; padding: 4px 6px; border: 1px solid #c9ced6; border-radius: 6px; }
input[type=text], input[type=password], input[type=url] { width: 100%; }
button { font: inherit; border: 1px solid #c9ced6; background: #fff; border-radius: 6px; padding: 4px 10px; cursor: pointer; }
button.primary { background: #222; color: #fff; border-color: #222; }
.ok { color: #2f9e44; } .err { color: #c92a2a; } .muted { color: #777; }
.item { display: flex; gap: 8px; align-items: center; margin: 6px 0; }
.item img { width: 36px; height: 36px; object-fit: cover; border-radius: 4px; }
.rule { border: 1px solid #dde1e6; border-radius: 8px; padding: 8px; margin: 8px 0; }
.cond { display: flex; gap: 6px; align-items: center; margin: 4px 0; }
```

- [ ] **Step 2: Popup.**

`extension/entrypoints/popup/index.html`:
```html
<!doctype html>
<html lang="vi">
  <head><meta charset="UTF-8" /><title>POD Radar</title></head>
  <body style="width: 320px"><div id="root"></div><script type="module" src="./main.tsx"></script></body>
</html>
```

`extension/entrypoints/popup/main.tsx`:
```tsx
import { createRoot } from 'react-dom/client';
import '../pages.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
```

`extension/entrypoints/popup/App.tsx`:
```tsx
import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { send } from '@/lib/messages';
import { loadSettings, saveSettings } from '@/lib/settings';
import type { Result, StatusResponse, TrackedItem } from '@/lib/types';

export function App() {
  const [enabled, setEnabled] = useState(true);
  const [status, setStatus] = useState<Result<StatusResponse> | null>(null);
  const [tracked, setTracked] = useState<TrackedItem[]>([]);

  useEffect(() => {
    loadSettings().then((s) => setEnabled(s.enabled));
    send<StatusResponse>({ type: 'status' }).then(setStatus);
    send<TrackedItem[]>({ type: 'tracked' }).then((r) => r.ok && setTracked(r.data));
  }, []);

  const toggle = async () => setEnabled((await saveSettings({ enabled: !enabled })).enabled);

  return (
    <div className="wrap">
      <h1>POD Radar cho Etsy</h1>
      <label><input type="checkbox" checked={enabled} onChange={toggle} /> Bật extension (tải lại trang Etsy để áp dụng)</label>
      {status == null ? <div className="muted">Đang kiểm tra…</div> : status.ok ? (
        <div className="ok">Đã kết nối Radar · quota Etsy còn {status.data.remaining_today ?? '—'}{status.data.quota_low ? ' (thấp)' : ''}</div>
      ) : <div className="err">{status.error.message}</div>}
      <h2>Mới theo dõi</h2>
      {tracked.length === 0 && <div className="muted">Chưa có listing nào.</div>}
      {tracked.map((t) => (
        <a key={t.listing_id} className="item" href={`https://www.etsy.com/listing/${t.listing_id}`} target="_blank" rel="noreferrer">
          {t.image_url && <img src={t.image_url} alt="" />}<span>{t.title}</span>
        </a>
      ))}
      <p><button onClick={() => browser.runtime.openOptionsPage()}>Tùy chọn</button></p>
    </div>
  );
}
```

- [ ] **Step 3: Options.**

`extension/entrypoints/options/index.html`:
```html
<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <meta name="manifest.open_in_tab" content="true" />
    <title>POD Radar: Tùy chọn</title>
  </head>
  <body><div id="root"></div><script type="module" src="./main.tsx"></script></body>
</html>
```

`extension/entrypoints/options/main.tsx`:
```tsx
import { createRoot } from 'react-dom/client';
import '../pages.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
```

`extension/entrypoints/options/RuleEditor.tsx`:
```tsx
import { METRIC_LABELS } from '@/lib/highlight';
import type { Condition, Metric, RuleSet } from '@/lib/types';

const METRICS = Object.keys(METRIC_LABELS) as Metric[];

export function RuleEditor({ rules, onChange }: { rules: RuleSet[]; onChange: (r: RuleSet[]) => void }) {
  const update = (i: number, patch: Partial<RuleSet>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const updateCond = (i: number, k: number, patch: Partial<Condition>) =>
    update(i, { conditions: rules[i].conditions.map((c, j) => (j === k ? { ...c, ...patch } : c)) });

  return (
    <div>
      {rules.map((r, i) => (
        <div className="rule" key={r.id}>
          <div className="cond">
            <input type="checkbox" checked={r.enabled} onChange={(e) => update(i, { enabled: e.target.checked })} />
            <input type="text" value={r.name} onChange={(e) => update(i, { name: e.target.value })} style={{ width: 160 }} />
            <input type="color" value={r.color} onChange={(e) => update(i, { color: e.target.value })} />
            <button onClick={() => onChange(rules.filter((_, j) => j !== i))}>Xoá</button>
          </div>
          {r.conditions.map((c, k) => (
            <div className="cond" key={k}>
              <select value={c.metric} onChange={(e) => updateCond(i, k, { metric: e.target.value as Metric })}>
                {METRICS.map((m) => <option key={m} value={m}>{METRIC_LABELS[m]}</option>)}
              </select>
              <select value={c.op} onChange={(e) => updateCond(i, k, { op: e.target.value as '>' | '<' })}>
                <option value=">">&gt;</option><option value="<">&lt;</option>
              </select>
              <input type="number" value={c.value} onChange={(e) => updateCond(i, k, { value: Number(e.target.value) })} style={{ width: 90 }} />
              <button onClick={() => update(i, { conditions: r.conditions.filter((_, j) => j !== k) })}>−</button>
            </div>
          ))}
          <button onClick={() => update(i, { conditions: [...r.conditions, { metric: 'views_per_day', op: '>', value: 10 }] })}>+ Điều kiện</button>
        </div>
      ))}
      <button onClick={() => onChange([...rules, { id: crypto.randomUUID(), name: 'Bộ mới', color: '#7048e8', enabled: true, conditions: [] }])}>+ Bộ highlight</button>
    </div>
  );
}
```

`extension/entrypoints/options/App.tsx`:
```tsx
import { useEffect, useState } from 'react';
import { DEFAULT_RULES } from '@/lib/highlight';
import { send } from '@/lib/messages';
import { loadSettings, saveSettings } from '@/lib/settings';
import type { Settings, StatusResponse } from '@/lib/types';
import { RuleEditor } from './RuleEditor';

export function App() {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { loadSettings().then(setS); }, []);
  if (!s) return null;

  const set = (patch: Partial<Settings>) => setS({ ...s, ...patch });
  const save = async () => { await saveSettings(s); setMsg({ ok: true, text: 'Đã lưu' }); };
  const test = async () => {
    await saveSettings(s);
    const r = await send<StatusResponse>({ type: 'status' });
    setMsg(r.ok ? { ok: true, text: `Kết nối được · quota Etsy còn ${r.data.remaining_today ?? '—'}` } : { ok: false, text: r.error.message });
  };
  const clearCache = async () => { await send({ type: 'clearCache' }); setMsg({ ok: true, text: 'Đã xoá bộ nhớ đệm' }); };

  return (
    <div className="wrap" style={{ maxWidth: 640 }}>
      <h1>POD Radar cho Etsy: Tùy chọn</h1>
      <h2>Kết nối Radar</h2>
      <label>URL Radar<input type="url" value={s.radarUrl} onChange={(e) => set({ radarUrl: e.target.value })} /></label>
      <label>User<input type="text" value={s.user} onChange={(e) => set({ user: e.target.value })} /></label>
      <label>Mật khẩu<input type="password" value={s.password} onChange={(e) => set({ password: e.target.value })} /></label>
      <button onClick={test}>Kiểm tra kết nối</button>
      <h2>Hiển thị</h2>
      <label><input type="checkbox" checked={s.showCards} onChange={(e) => set({ showCards: e.target.checked })} /> Thanh số liệu trên từng listing</label>
      <label><input type="checkbox" checked={s.showPanel} onChange={(e) => set({ showPanel: e.target.checked })} /> Bảng bên phải ở trang listing / shop</label>
      <h2>Highlight</h2>
      <RuleEditor rules={s.rules} onChange={(rules) => set({ rules })} />
      <p><button onClick={() => set({ rules: DEFAULT_RULES })}>Khôi phục bộ mặc định</button></p>
      <p>
        <button className="primary" onClick={save}>Lưu</button>{' '}
        <button onClick={clearCache}>Xoá bộ nhớ đệm</button>
      </p>
      {msg && <div className={msg.ok ? 'ok' : 'err'}>{msg.text}</div>}
    </div>
  );
}
```

- [ ] **Step 4: Type check, test, build**

Run: `cd extension && npx tsc --noEmit && npm test && npx wxt build && grep -E '"(options_ui|options_page|action)"' .output/chrome-mv3/manifest.json`
Expected: no errors; the manifest has `action` (popup) and options.

- [ ] **Step 5: Commit**

```bash
git add extension/entrypoints/popup extension/entrypoints/options extension/entrypoints/pages.css
git commit -m "feat(extension): popup (status, tracked) and options (connection, display, highlight rules)"
```

---

### Task 13: End-to-end check in Chrome and README

**Files:**
- Create: `extension/README.md`
- Modify: `README.md` (one short section linking to `extension/README.md`)

- [ ] **Step 1: Run the backend on a copy of the DB.** Use the `preview-on-db-copy` skill; it copies `backend/data/radar.db` and runs `alembic upgrade head` on the **copy**. Start the API on port 8020 against that copy, never the live DB. If `make up` is already serving :8020 (the live app on this Mac), use another port, e.g. 8021, and set the Options URL to `http://localhost:8021`. Add `http://localhost:8021/*` to `host_permissions` for this check only, and do not commit that change.

- [ ] **Step 2: Load the extension.** Build with `cd extension && npx wxt build`, then load `.output/chrome-mv3` with chrome-devtools `install_extension` (or chrome://extensions → Load unpacked). In Options:
  - set the URL to the local API;
  - leave the password empty (no Caddy locally);
  - click "Kiểm tra kết nối". Expected: "Kết nối được".

- [ ] **Step 3: Check the pages** with chrome-devtools `new_page`, and `take_screenshot` each page:
  - `https://www.etsy.com/search?q=nurse+shirt`: every card has a stats bar within about 2 s, with numbers or "Radar: không có số liệu". Cards that match a rule have a coloured outline and a label. Clicking a bar opens the panel.
  - A listing page: the panel shows numbers and tags. Click a tag, then paste it somewhere to confirm the copy. "Tải ảnh (.zip)" downloads a zip. "Theo dõi" either succeeds (apparel from a US shop) or shows the 422 message.
  - A shop page: the shop panel shows sold count and "Theo dõi shop".
  - Wrong password test: with the local API there is no auth, so test the `auth` path against the VPS URL with a wrong password. The cards should show "⚠ Chưa kết nối Radar".

  Check `list_console_messages` for errors from the extension.

- [ ] **Step 4: README** `extension/README.md`:

```markdown
# POD Radar cho Etsy (browser extension)

Shows the Radar's numbers on etsy.com: a stats bar on every listing card, a side panel with history on listing and
shop pages, highlight rules, one-click tracking (the 08:00 / 20:00 scans then refresh the listing or shop).

## Build and install
    cd extension
    npm install
    npm test              # unit tests (Vitest)
    npx wxt build         # → .output/chrome-mv3
Chrome → chrome://extensions → Developer mode → Load unpacked → `extension/.output/chrome-mv3`.
Then open the extension's Options and set the Radar URL, user `radar`, and the Caddy password.

`npx wxt` runs a dev build with auto-reload.

## How it works
- All requests go through the background service worker to `/api/ext/*` (backend/app/api/ext.py), with HTTP Basic
  auth for the VPS's Caddy. Results are cached 6 h in `chrome.storage.local`.
- The backend answers from the Radar DB first, then from its own 6 h cache, then live from Etsy (stops when the
  daily quota is below `quota_reserve`).
- Etsy DOM selectors are all in `lib/etsy-dom.ts`; when Etsy changes its pages, fix them there and recapture the
  fixtures in `tests/fixtures/`.
- Per-listing sales are not available from Etsy; shop sales per day are estimates from daily shop snapshots.
```

In the root `README.md`, add after the "Chạy" section:
```markdown
## Extension cho Etsy

Xem `extension/README.md`: thanh số liệu trên từng listing Etsy, bảng bên phải, highlight, nút Theo dõi.
```

- [ ] **Step 5: Final verification**

Run: `cd backend && uv run pytest -q && cd ../extension && npm test && npx tsc --noEmit`
Expected: all PASS.

- [ ] **Step 6: Commit** (do not push; deploying the backend is the user's call)

```bash
git add extension/README.md README.md
git commit -m "docs(extension): build, install and how it works"
```

---

## Deploy (only when the user asks)

1. `git push` to `main`. Within about 5 minutes the VPS runs the backend tests, backs up the DB, applies migration `c1e3a5b7d902`, and restarts.
2. Check: `curl -u radar:<password> https://207-211-166-68.sslip.io/api/ext/status`. Expected: `{"ok":true,...}`.
3. In the extension Options, set the VPS URL and the password, then click "Kiểm tra kết nối".
