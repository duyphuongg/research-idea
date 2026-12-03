from datetime import date, datetime, timedelta

import pytest

from app.models import Product, ProductSnapshot, Shop, ShopSnapshot

L = date(2026, 10, 9)


def d(days_ago: int) -> date:
    return L - timedelta(days=days_ago)


def add_shop(session, shop_id, snaps, opened=None, watched=False, last_seen=L):
    """snaps: list of (days_ago, sold, listings, rating)."""
    session.add(Shop(
        id=shop_id, name=f"Shop{shop_id}", url=f"https://etsy.com/shop/{shop_id}", icon_url=None,
        opened_at=opened, first_seen=d(40), last_seen=last_seen,
        watched_at=datetime(2026, 10, 1) if watched else None,
    ))
    for ago, sold, listings, rating in snaps:
        session.add(ShopSnapshot(shop_id=shop_id, date=d(ago), sold_count=sold, favorers=sold // 10,
                                 listing_count=listings, review_average=rating, review_count=5))
    session.flush()


@pytest.fixture
def shops(session):
    # id: 7d sales, sold, listings, spl, opened, rating
    add_shop(session, 1, [(30, 40000, 100, 4.9), (7, 50000, 100, 4.9), (0, 60000, 100, 4.9)],
             opened=datetime(2026, 2, 1), watched=True)          # 7d 10000, spl 600
    add_shop(session, 2, [(7, 2000, 500, 4.6), (0, 2100, 500, 4.6)],
             opened=datetime(2025, 5, 1))                        # 7d 100, spl 4.2
    add_shop(session, 3, [(0, 12000, 2000, 4.85)], opened=datetime(2020, 1, 1))  # 7d None, spl 6
    add_shop(session, 4, [(2, 900, 30, None), (0, 990, 30, None)], last_seen=d(1))  # 7d 90 (2 days)
    session.add(Product(source="etsy", external_id="a", title="Funny Nurse Shirt", url="https://e/a",
                        product_type="tshirt", shop_id=2, listed_at=datetime(2026, 9, 1)))
    session.add(Product(source="etsy", external_id="b", title="Nursery Tee", url="https://e/b",
                        product_type="tshirt", shop_id=3))
    session.commit()


def ids(resp):
    assert resp.status_code == 200, resp.text
    return [item["id"] for item in resp.json()["items"]]


def test_list_default_sort_sales_7d_none_last(client, shops):
    resp = client.get("/api/shops")
    body = resp.json()
    assert body["total"] == 4
    assert body["latest_date"] == "2026-10-09"
    assert ids(resp) == [1, 2, 4, 3]
    first = body["items"][0]
    assert first["sales_7d"] == {"value": 10000, "days": 7}
    assert first["sales_30d"] == {"value": 20000, "days": 30}
    assert first["favorers_7d"] == {"value": 1000, "days": 7}
    assert first["opened_year"] == 2026
    assert first["watched"] is True
    assert first["sales_per_listing"] == pytest.approx(600)
    assert first["review_count"] == 5
    assert first["last_seen"] == "2026-10-09"
    assert body["items"][2]["sales_7d"] == {"value": 90, "days": 2}
    assert body["items"][3]["sales_7d"] is None


def test_list_sort_asc_keeps_none_last(client, shops):
    # full 7-day values first (asc), then the partial 2-day value, then None
    assert ids(client.get("/api/shops?order=asc")) == [2, 1, 4, 3]
    assert ids(client.get("/api/shops?sort=review_average")) == [1, 3, 2, 4]
    assert ids(client.get("/api/shops?sort=review_average&order=asc")) == [2, 3, 1, 4]
    assert ids(client.get("/api/shops?sort=opened_at")) == [1, 2, 3, 4]
    assert ids(client.get("/api/shops?sort=sold_count&order=asc")) == [4, 2, 3, 1]
    assert ids(client.get("/api/shops?sort=last_seen&order=asc"))[0] == 4


def test_sales_sort_ranks_full_window_before_partial_spans(client, session, shops):
    add_shop(session, 5, [(3, 0, 10, None), (0, 5000, 10, None)])  # 7d/30d +5000 over only 3 days
    session.commit()
    assert ids(client.get("/api/shops?sort=sales_7d")) == [1, 2, 5, 4, 3]
    assert ids(client.get("/api/shops?sort=sales_7d&order=asc")) == [2, 1, 4, 5, 3]
    # 30d: only shop 1 covers 30 days; shops 2 (7 days), 5 and 4 are partial
    assert ids(client.get("/api/shops?sort=sales_30d")) == [1, 5, 2, 4, 3]


def test_list_filters(client, shops):
    assert ids(client.get("/api/shops?min_sales=5000")) == [1, 3]
    assert ids(client.get("/api/shops?listings=lt200")) == [1, 4]
    assert ids(client.get("/api/shops?listings=200_1000")) == [2]
    assert ids(client.get("/api/shops?listings=gt1000")) == [3]
    assert ids(client.get("/api/shops?min_spl=30")) == [1, 4]
    assert ids(client.get("/api/shops?min_spl=50")) == [1]
    assert ids(client.get("/api/shops?opened=2026")) == [1]
    assert ids(client.get("/api/shops?opened=2025plus")) == [1, 2]
    assert ids(client.get("/api/shops?opened=before2024")) == [3]
    assert ids(client.get("/api/shops?min_rating=4.8")) == [1, 3]
    assert ids(client.get("/api/shops?watched=true")) == [1]
    assert ids(client.get("/api/shops?watched=false")) == [2, 4, 3]


def test_list_q_whole_word(client, shops):
    assert ids(client.get("/api/shops?q=nurse")) == [2]
    assert ids(client.get("/api/shops?q=%20")) == [1, 2, 4, 3]


def test_list_pagination_and_validation(client, shops):
    resp = client.get("/api/shops?limit=2&offset=1")
    assert resp.json()["total"] == 4
    assert ids(resp) == [2, 4]
    assert client.get("/api/shops?sort=bogus").status_code == 422
    assert client.get("/api/shops?listings=bogus").status_code == 422


def test_list_empty(client):
    body = client.get("/api/shops").json()
    assert body == {"total": 0, "latest_date": None, "items": []}


def test_detail(client, session, shops):
    for i in range(30):
        session.add(Product(source="etsy", external_id=f"x{i}", title=f"Teacher Tee {i}",
                            url=f"https://e/x{i}", product_type="tshirt", shop_id=1,
                            listed_at=datetime(2026, 1, 1) + timedelta(days=i)))
    session.flush()
    session.add(ProductSnapshot(product_id=session.query(Product).filter_by(external_id="x29").one().id,
                                date=L, favorites=7))
    session.add(ShopSnapshot(shop_id=1, date=d(120), sold_count=1, favorers=0, listing_count=1))
    session.commit()

    body = client.get("/api/shops/1").json()
    assert body["id"] == 1 and body["name"] == "Shop1"
    assert [p["date"] for p in body["series"]] == [str(d(30)), str(d(7)), str(L)]
    assert body["series"][-1] == {"date": str(L), "sold_count": 60000, "favorers": 6000}
    assert len(body["products"]) == 24
    newest = body["products"][0]
    assert newest["title"] == "Teacher Tee 29"
    assert newest["favorites"] == 7
    assert {"id", "title", "url", "image_url", "price", "currency", "product_type", "hot", "keywords"} <= set(newest)


def test_detail_404(client, shops):
    assert client.get("/api/shops/999").status_code == 404


def test_watch_toggle(client, session, shops):
    resp = client.post("/api/shops/2/watch")
    assert resp.status_code == 200
    assert resp.json()["watched"] is True
    assert resp.json()["sales_7d"] == {"value": 100, "days": 7}
    session.expire_all()
    assert session.get(Shop, 2).watched_at is not None

    resp = client.delete("/api/shops/2/watch")
    assert resp.json()["watched"] is False
    session.expire_all()
    assert session.get(Shop, 2).watched_at is None

    assert client.post("/api/shops/999/watch").status_code == 404
    assert client.delete("/api/shops/999/watch").status_code == 404


def test_pace_revenue_and_spark(client, session, shops):
    add_shop(session, 5, [(14, 1000, 10, 5.0), (7, 1100, 10, 5.0), (0, 1250, 10, 5.0)])
    for n, price in enumerate((20.0, 30.0, 25.0)):
        session.add(Product(source="etsy", external_id=f"p{n}", title="x", url="https://e/x", product_type="tshirt",
                            shop_id=5, price=price, currency="USD"))
    session.add(Product(source="etsy", external_id="eur", title="x", url="https://e/x", product_type="tshirt",
                        shop_id=5, price=999.0, currency="EUR"))
    session.commit()
    items = {i["id"]: i for i in client.get("/api/shops").json()["items"]}
    five = items[5]
    assert five["pace"] == pytest.approx(1.5)  # 150 this week vs 100 the week before
    assert five["median_price"] == 25.0
    assert five["revenue_7d"] == pytest.approx(150 * 25.0)
    assert five["spark"] == [1000, 1100, 1250]
    assert items[1]["pace"] is None  # no previous week reaching back 14 days
    assert ids(client.get("/api/shops?sort=pace"))[0] == 5
    assert ids(client.get("/api/shops?sort=revenue_7d"))[0] == 5


def test_pace_needs_a_real_previous_week(client, session, shops):
    add_shop(session, 6, [(14, 100, 10, 5.0), (7, 105, 10, 5.0), (0, 140, 10, 5.0)])  # 5 → 35 orders
    session.commit()
    six = next(i for i in client.get("/api/shops").json()["items"] if i["id"] == 6)
    assert six["pace"] is None


def test_listings_7d_and_sort(client, session, shops):
    add_shop(session, 7, [(7, 500, 40, 5.0), (0, 520, 95, 5.0)])  # +55 listings in a week
    session.commit()
    items = {i["id"]: i for i in client.get("/api/shops").json()["items"]}
    assert items[7]["listings_7d"] == {"value": 55, "days": 7}
    assert items[1]["listings_7d"] == {"value": 0, "days": 7}
    assert items[3]["listings_7d"] is None  # one snapshot only
    assert ids(client.get("/api/shops?sort=listings_7d"))[0] == 7


def test_listings_7d_ignores_vacation_zero(client, session, shops):
    add_shop(session, 8, [(8, 900, 3000, 5.0), (7, 900, 0, 5.0), (1, 900, 0, 5.0), (0, 905, 3010, 5.0)])
    session.commit()
    eight = next(i for i in client.get("/api/shops").json()["items"] if i["id"] == 8)
    assert eight["listings_7d"] == {"value": 10, "days": 8}  # base = last real count, not the vacation 0
