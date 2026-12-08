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
    assert "900" in tracked_listing_ids(session, TODAY, SignalsConfig(queries=()))


def test_gone_extension_tracked_listing_is_not_requested(session):
    track(session, "901", listed_at=datetime(2024, 1, 1), status="gone")
    assert "901" not in tracked_listing_ids(session, TODAY, SignalsConfig(queries=()))


def test_prune_keeps_extension_tracked_history(session):
    product = track(session, "902", listed_at=datetime(2024, 1, 1))
    old = TODAY - timedelta(days=200)
    session.add(ProductSnapshot(product_id=product.id, date=old, views=5))
    session.commit()
    prune_tracked_snapshots(session, TODAY, SignalsConfig(queries=()))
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
