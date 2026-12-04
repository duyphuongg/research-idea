from datetime import date, datetime

import pytest

from app.analysis.shopify import ShopifyConfig, load_shopify_config, normalize_domain, parse_product
from app.connectors.base import ConnectorError
from app.models import Alert, ShopifyProduct, ShopifyStore
from app.pipeline import shopify as shopify_mod
from app.pipeline.shopify import run_shopify, store_catalogue
from app.services.alerts import detect_alerts

D1 = date(2026, 11, 10)
D2 = date(2026, 11, 11)


def raw(pid, title="Funny Cat Shirt", price="24.99", tags="cat, funny", published="2026-11-10T08:00:00-05:00"):
    return {
        "id": pid, "handle": f"p-{pid}", "title": title, "product_type": "T-Shirt", "tags": tags,
        "published_at": published, "variants": [{"price": price}, {"price": "19.50"}],
        "images": [{"src": f"https://cdn.shopify.com/{pid}.jpg"}],
    }


def test_normalize_domain():
    assert normalize_domain("https://Shop.Example.com/collections/new?x=1") == "shop.example.com"
    assert normalize_domain("example.myshopify.com") == "example.myshopify.com"
    assert normalize_domain("not a url") is None
    assert normalize_domain("localhost") is None
    assert normalize_domain("") is None


def test_parse_product():
    item = parse_product(raw(7), "shop.com")
    assert item["product_id"] == 7 and item["url"] == "https://shop.com/products/p-7"
    assert item["price"] == 19.5  # cheapest variant
    assert item["tags"] == ["cat", "funny"]
    assert item["published_at"] == datetime(2026, 11, 10, 13, 0)  # UTC, naive
    assert item["image_url"] == "https://cdn.shopify.com/7.jpg"
    assert parse_product({"id": 1}, "shop.com") is None


def test_config_file():
    assert load_shopify_config() == ShopifyConfig()


def test_baseline_then_new(session):
    store = ShopifyStore(domain="shop.com", name="Shop")
    session.add(store)
    session.flush()
    assert store_catalogue(session, store, [raw(1), raw(2)], D1) == 0  # baseline
    assert store.baseline_done and store.product_count == 2
    assert store_catalogue(session, store, [raw(1, title="Renamed"), raw(2), raw(3), raw(4)], D2) == 2
    rows = {p.product_id: p for p in session.query(ShopifyProduct)}
    assert rows[1].title == "Renamed" and rows[1].is_new is False
    assert rows[3].is_new and rows[3].first_seen_on == D2
    assert store.product_count == 4


class FakeClient:
    def __init__(self, cfg, catalogues):
        self.catalogues = catalogues

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return None

    async def catalogue(self, domain):
        result = self.catalogues[domain]
        if isinstance(result, Exception):
            raise result
        return result


async def test_run_continues_after_a_failing_store(session_factory, session):
    session.add_all([ShopifyStore(domain="a.com", name="A", baseline_done=True),
                     ShopifyStore(domain="b.com", name="B", baseline_done=True)])
    session.commit()
    cats = {"a.com": ConnectorError("HTTP 404"), "b.com": [raw(1), raw(2), raw(3)]}
    await run_shopify(session_factory, D2, config=ShopifyConfig(), client_factory=lambda cfg: FakeClient(cfg, cats))
    session.expire_all()
    a, b = session.get(ShopifyStore, "a.com"), session.get(ShopifyStore, "b.com")
    assert a.last_status == "failed" and "404" in a.last_error
    assert b.last_status == "ok" and b.product_count == 3

    alerts = [x for x in detect_alerts(session, D2) if x.kind == "shopify"]
    assert [x.title for x in alerts] == ["B"]
    assert alerts[0].reason.startswith("3 mẫu mới")
    assert alerts[0].link == "/competitors?domain=b.com&new=1"
    session.commit()
    assert session.query(Alert).filter_by(kind="shopify").count() == 1


@pytest.fixture
def fake_shopify(monkeypatch):
    async def catalogue(self, domain, max_pages=None):
        if domain == "nope.com":
            raise ConnectorError("nope.com: no products.json feed")
        return [raw(1, title="Mickey Mouse Tee"), raw(2)]

    async def store_name(self, domain):
        return "Cool Tees"

    monkeypatch.setattr(shopify_mod.ShopifyClient, "catalogue", catalogue)
    monkeypatch.setattr(shopify_mod.ShopifyClient, "store_name", store_name)


def test_api_add_list_products_remove(client, session, fake_shopify):
    r = client.post("/api/competitors", json={"url": "https://CoolTees.com/collections/all"})
    assert r.status_code == 201, r.text
    assert r.json()["domain"] == "cooltees.com" and r.json()["name"] == "Cool Tees"
    assert r.json()["product_count"] == 2 and r.json()["new_count"] == 0
    assert client.post("/api/competitors", json={"url": "cooltees.com"}).status_code == 409
    assert client.post("/api/competitors", json={"url": "nope.com"}).status_code == 422
    assert client.post("/api/competitors", json={"url": "???"}).status_code == 422

    page = client.get("/api/competitors/cooltees.com/products").json()
    assert page["total"] == 2
    levels = {i["title"]: i["ip_level"] for i in page["items"]}
    assert levels["Mickey Mouse Tee"] == "red"
    assert client.get("/api/competitors/cooltees.com/products?new_only=true").json()["total"] == 0

    assert [c["domain"] for c in client.get("/api/competitors").json()] == ["cooltees.com"]
    assert client.delete("/api/competitors/cooltees.com").status_code == 204
    assert client.get("/api/competitors").json() == []
    assert session.query(ShopifyProduct).count() == 0


def test_api_add_twice_at_once_is_409(client, session, fake_shopify, monkeypatch, session_factory):
    from app.models import ShopifyStore

    async def catalogue(self, domain, max_pages=None):  # another request adds the shop while this one fetches
        with session_factory() as other:
            other.add(ShopifyStore(domain=domain, name="X", baseline_done=False))
            other.commit()
        return [raw(1)]

    monkeypatch.setattr(shopify_mod.ShopifyClient, "catalogue", catalogue)
    r = client.post("/api/competitors", json={"url": "race.com"})
    assert r.status_code == 409, r.text
    assert [c["domain"] for c in client.get("/api/competitors").json()] == ["race.com"]
