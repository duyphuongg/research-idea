from datetime import datetime, timedelta

import httpx
import respx
from sqlalchemy import select

from app.clock import utc_today
from app.connectors.base import ShopInfo
from app.models import ExtTrackedListing, ListingSignal, Product, Shop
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
