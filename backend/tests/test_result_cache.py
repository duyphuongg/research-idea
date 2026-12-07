"""The per-scan result cache: reused until a scan run finishes, never stale for user edits."""

from datetime import date, datetime

import pytest

import app.services.cache as result_cache
from app.db import utcnow
from app.models import Product, ProductSnapshot, ScanRun, Shop, ShopSnapshot


@pytest.fixture(autouse=True)
def cache_on():
    result_cache.enabled = True
    yield
    result_cache.enabled = False


def finish_scan(session):
    session.add(ScanRun(source="etsy", status="ok", finished_at=utcnow()))
    session.commit()


def test_per_scan_reuses_until_a_scan_finishes(session):
    calls = []

    def compute(s):
        calls.append(1)
        return len(calls)

    assert result_cache.per_scan(session, "x", compute) == 1
    assert result_cache.per_scan(session, "x", compute) == 1
    assert result_cache.per_scan(session, "x", compute, arg="other") == 2
    finish_scan(session)
    assert result_cache.per_scan(session, "x", compute) == 3


def test_per_scan_off_always_computes(session):
    result_cache.enabled = False
    assert [result_cache.per_scan(session, "x", lambda s: object()) for _ in range(2)][0] is not None
    assert result_cache._store == {}


@pytest.fixture
def data(session):
    session.add(Shop(id=1, name="Shop1", url="u", first_seen=date(2026, 10, 1), last_seen=date(2026, 10, 9)))
    for d, sold in ((date(2026, 10, 2), 100), (date(2026, 10, 9), 170)):
        session.add(ShopSnapshot(shop_id=1, date=d, sold_count=sold, listing_count=10))
    p = Product(source="etsy", external_id="a", title="Funny Nurse Shirt", url="https://e/a", product_type="tshirt",
                shop_id=1, listed_at=datetime(2026, 9, 20), price=20.0, currency="USD", tags=["nurse", "funny"])
    session.add(p)
    session.flush()
    for d, fav in ((date(2026, 10, 2), 10), (date(2026, 10, 9), 80)):
        session.add(ProductSnapshot(product_id=p.id, date=d, favorites=fav))
    session.commit()


def test_cached_pages_answer_the_same_twice(client, data):
    for url in ("/api/products", "/api/shops", "/api/shops/1", "/api/tools/tag?tag=nurse"):
        first = client.get(url)
        assert first.status_code == 200, (url, first.text)
        assert client.get(url).json() == first.json(), url  # second answer comes from the cache


def test_watching_a_shop_shows_at_once_with_a_cached_list(client, data):
    assert client.get("/api/shops").json()["items"][0]["watched"] is False
    assert client.post("/api/shops/1/watch").status_code == 200
    assert client.get("/api/shops").json()["items"][0]["watched"] is True


def test_new_scan_refreshes_cached_metrics(client, data, session):
    assert client.get("/api/shops").json()["items"][0]["sold_count"] == 170
    session.add(ShopSnapshot(shop_id=1, date=date(2026, 10, 10), sold_count=200, listing_count=10))
    session.commit()
    assert client.get("/api/shops").json()["items"][0]["sold_count"] == 170  # same scan: cached
    finish_scan(session)
    assert client.get("/api/shops").json()["items"][0]["sold_count"] == 200


def test_cached_products_survive_a_rollback_in_another_session(client, data, session_factory):
    from app.services.hot import compute_product_metrics

    first = client.get("/api/products").json()
    with session_factory() as s:
        products, _ = compute_product_metrics(s)  # from the cache
        s.rollback()
        s.expire_all()
    assert products[0].title == "Funny Nurse Shirt"
    assert client.get("/api/products").json() == first


def test_tag_research_ip_level_is_not_cached(client, data, monkeypatch):
    from app.analysis.ip_check import IpIndex
    import app.services.tools as tools

    assert client.get("/api/tools/tag?tag=nurse").json()["ip_level"] == "green"
    monkeypatch.setattr(tools, "ip_index", lambda s: IpIndex(terms={"red": {"x": ["nurse"]}, "yellow": {}}))
    assert client.get("/api/tools/tag?tag=nurse").json()["ip_level"] == "red"
