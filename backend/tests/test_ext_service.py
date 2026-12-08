from datetime import date, datetime, timedelta

import httpx
import respx

from app.analysis.listing_signals import SignalsConfig
from app.connectors.base import ShopInfo
from app.models import ExtListingCache, ExtTrackedListing, ListingSignal, ProductSnapshot, Shop
from app.pipeline.listing_signals import EtsySignalsClient, prune_tracked_snapshots, tracked_listing_ids
from app.pipeline.store import upsert_product
from app.services.ext import (
    QuotaState, cached_payloads, from_db, from_payload, parse_ids, shop_stats, store_payloads,
)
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


class FakeClock:
    def __init__(self, now):
        self.now = now

    def __call__(self):
        return self.now


def test_quota_state():
    assert QuotaState().low(800) is False
    state = QuotaState(clock=FakeClock(datetime(2026, 12, 8, 10, 0)))
    state.record(799)
    assert state.low(800) is True
    state.record(800)
    assert state.low(800) is False
    state.record(None)  # a response without the header keeps the last value
    assert state.remaining_today == 800


def test_quota_expires_after_one_hour():
    clock = FakeClock(datetime(2026, 12, 8, 10, 0))
    state = QuotaState(clock=clock)
    state.record(10)
    clock.now = datetime(2026, 12, 8, 10, 59)
    assert state.low(800) is True
    clock.now = datetime(2026, 12, 8, 11, 0)
    assert state.remaining_today is None and state.low(800) is False


def test_quota_expires_on_utc_date_rollover():
    clock = FakeClock(datetime(2026, 12, 8, 23, 50))
    state = QuotaState(clock=clock)
    state.record(10)
    clock.now = datetime(2026, 12, 9, 0, 5)  # only 15 minutes later, but a new Etsy day
    assert state.remaining_today is None and state.low(800) is False


def test_quota_low_does_not_latch():
    clock = FakeClock(datetime(2026, 12, 8, 10, 0))
    state = QuotaState(clock=clock)
    state.record(10)
    assert state.low(800) is True
    clock.now = datetime(2026, 12, 8, 12, 0)
    assert state.low(800) is False
    state.record(5000)
    assert state.low(800) is False


def test_track_listing_revives_gone_signal(session):
    from app.services.ext import track_listing
    from tests.test_api_ext import live_listing
    product = track(session, "777", datetime(2026, 11, 1), status="gone")
    track_listing(session, live_listing(777), TODAY)
    session.flush()
    assert session.get(ListingSignal, product.id).status == "calibrating"
