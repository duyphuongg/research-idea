from datetime import date, datetime

import pytest

from app.keywords import get_or_create_keyword
from app.models import ListingSignal, Product

D = date(2026, 10, 5)
OLD = date(2026, 10, 4)


def _product(session, n, tags=None, listed_at=None):
    p = Product(
        source="etsy", external_id=str(n), title=f"t{n}", url=f"https://e/{n}",
        shop_name="shop", price=20.0, currency="USD", product_type="tshirt",
        listed_at=listed_at, shop_sold_count=5, tags=tags,
    )
    session.add(p)
    session.flush()
    return p


def _signal(session, p, status, updated_on=D, **kw):
    kw.setdefault("age_days", 5)
    session.add(ListingSignal(
        product_id=p.id, discovered_on=OLD, discovery_query="q", status=status,
        updated_on=updated_on, **kw,
    ))


@pytest.fixture
def data(session):
    kw = get_or_create_keyword(session, "vintage sasquatch")
    a = _product(session, 1, ["vintage sasquatch", "other"], datetime(2026, 10, 1))
    b = _product(session, 2, None, datetime(2026, 10, 3))
    c = _product(session, 3, None, datetime(2026, 9, 1))
    g = _product(session, 4, None, datetime(2026, 10, 2))
    _signal(session, a, "super_breakout", age_days=4, delta_saves=9.0, dsr=0.1, delta_views=1.0)
    _signal(session, b, "normal", age_days=2, delta_saves=None, dsr=0.5, delta_views=5.0)
    _signal(session, c, "steady_grower", age_days=30, delta_saves=3.0, dsr=None, delta_views=None)
    _signal(session, g, "gone", age_days=3, delta_saves=1.0)
    _signal(session, _product(session, 5), "steady_grower", updated_on=OLD)
    session.commit()
    return kw.id


def ids(r):
    return [i["product_id"] for i in r.json()["items"]]


def test_empty(client):
    r = client.get("/api/signals")
    assert r.json() == {"updated_on": None, "counts": {}, "total": 0, "items": [], "missing_days": []}


def test_default_signals_and_counts(client, data):
    body = client.get("/api/signals").json()
    assert body["updated_on"] == "2026-10-05"
    assert [i["product_id"] for i in body["items"]] == [1, 3]
    assert body["total"] == 2
    assert body["counts"] == {"super_breakout": 1, "normal": 1, "steady_grower": 1}
    first = body["items"][0]
    assert first["tags"] == [
        {"tag": "vintage sasquatch", "keyword_id": data},
        {"tag": "other", "keyword_id": None},
    ]
    assert first["status"] == "super_breakout"


def test_proven_sellers_have_their_own_tab(client, data, session):
    _signal(session, _product(session, 6, None, datetime(2026, 8, 1)), "graduated", age_days=60, delta_saves=1.0)
    session.commit()
    body = client.get("/api/signals").json()
    assert 6 not in [i["product_id"] for i in body["items"]] and body["counts"]["graduated"] == 1
    assert [i["product_id"] for i in client.get("/api/signals?status=graduated").json()["items"]] == [6]


def test_all_excludes_gone(client, data):
    r = client.get("/api/signals?status=all")
    assert sorted(ids(r)) == [1, 2, 3]
    assert r.json()["total"] == 3


def test_status_gone_and_single(client, data):
    assert ids(client.get("/api/signals?status=gone")) == [4]
    assert ids(client.get("/api/signals?status=normal")) == [2]


def test_sort(client, data):
    assert ids(client.get("/api/signals?status=all&sort=newest")) == [2, 1, 3]
    assert ids(client.get("/api/signals?status=all&sort=delta_saves")) == [1, 3, 2]
    assert ids(client.get("/api/signals?status=all&sort=dsr")) == [2, 1, 3]
    assert ids(client.get("/api/signals?status=all&sort=delta_views")) == [2, 1, 3]


def test_max_age_limit_offset(client, data):
    assert ids(client.get("/api/signals?status=all&max_age=3")) == [2]
    r = client.get("/api/signals?status=all&limit=1&offset=1")
    assert ids(r) == [3] and r.json()["total"] == 3


def test_bad_params(client, data):
    assert client.get("/api/signals?status=bogus").status_code == 422
    assert client.get("/api/signals?sort=bogus").status_code == 422
    assert client.get("/api/signals?max_age=0").status_code == 422


def test_signals_keyword_filter(client, session):
    a = _product(session, 11)
    b = _product(session, 12)
    a.title = "Pickleball Queen Tee"
    b.title = "Dog Tee"
    _signal(session, a, "steady_grower")
    _signal(session, b, "steady_grower")
    _signal(session, _product(session, 13), "normal")  # title t13: excluded from counts by keyword
    session.commit()
    r = client.get("/api/signals", params={"keyword": "Pickleball", "status": "all"})
    body = r.json()
    assert [i["title"] for i in body["items"]] == ["Pickleball Queen Tee"]
    assert body["total"] == 1
    assert body["counts"] == {"steady_grower": 1}
    unfiltered = client.get("/api/signals", params={"status": "all"}).json()
    assert unfiltered["total"] == 3


def test_items_carry_saves_spark(client, session, data):
    from app.models import ProductSnapshot

    for day, fav in ((date(2026, 9, 20), 1), (date(2026, 10, 3), 4), (D, 10)):
        session.add(ProductSnapshot(product_id=1, date=day, favorites=fav, views=fav * 10))
    session.commit()
    items = {i["product_id"]: i for i in client.get("/api/signals?status=all").json()["items"]}
    assert items[1]["spark"] == [4, 10]  # 09-20 is older than 14 days
    assert items[2]["spark"] == []


def test_momentum_sort_and_spike_flag(client, session, data):
    session.query(ListingSignal).filter_by(product_id=1).update({"momentum": 2.0, "top_share": 0.9})
    session.query(ListingSignal).filter_by(product_id=3).update({"momentum": 3.0, "top_share": 0.3})
    session.commit()
    r = client.get("/api/signals?sort=momentum")
    assert ids(r) == [3, 1]
    items = {i["product_id"]: i for i in r.json()["items"]}
    assert items[1]["spike"] is True and items[3]["spike"] is False
    assert items[3]["momentum"] == 3.0


def test_speed_sort_uses_steady_rate_else_daily_change(client, session, data):
    # 1: momentum 2 (delta 9) → 2; 3: no momentum, delta 3 → 3
    session.query(ListingSignal).filter_by(product_id=1).update({"momentum": 2.0})
    session.commit()
    assert ids(client.get("/api/signals")) == [3, 1]  # speed is the default
    assert ids(client.get("/api/signals?sort=delta_saves")) == [1, 3]


def test_items_carry_ip_label_without_hiding(client, session, data):
    session.query(Product).filter_by(id=1).update({"title": "NFL Sunday Football Shirt"})
    session.commit()
    items = {i["product_id"]: i for i in client.get("/api/signals").json()["items"]}
    assert items[1]["ip_level"] == "red" and items[1]["ip_terms"] == ["nfl"]
    assert items[3]["ip_level"] == "green" and items[3]["ip_terms"] == []


def test_new_hot_and_heating_sorts(client, session, data):
    session.query(ListingSignal).filter_by(product_id=1).update({"hot_since": date(2026, 10, 1), "heating": 1.0})
    session.query(ListingSignal).filter_by(product_id=3).update({"hot_since": date(2026, 10, 4), "heating": 5.0})
    session.commit()
    assert ids(client.get("/api/signals?sort=new_hot")) == [3, 1]
    assert ids(client.get("/api/signals?sort=heating")) == [3, 1]
    item = client.get("/api/signals?sort=heating").json()["items"][0]
    assert item["hot_since"] == "2026-10-04" and item["heating"] == 5.0


def test_missing_days_and_hot_tags(client, session, data):
    from app.models import ProductSnapshot

    for d in (date(2026, 9, 1), date(2026, 10, 1), date(2026, 10, 2), date(2026, 10, 5)):
        session.add(ProductSnapshot(product_id=1, date=d, favorites=1))
    session.add(ProductSnapshot(product_id=2, date=date(2026, 10, 5), favorites=1))
    session.query(Product).filter_by(id=2).update({"tags": ["vintage sasquatch"]})
    session.commit()
    body = client.get("/api/signals").json()
    assert body["missing_days"] == ["2026-09-29", "2026-09-30", "2026-10-03", "2026-10-04"]
    tags = client.get("/api/signals/hot-tags").json()
    assert tags == [{"tag": "other", "hot_listings": 1}, {"tag": "vintage sasquatch", "hot_listings": 1}]


def _listing(session, n, status="steady_grower", *, title=None, tags=None, shop="shop", price=20.0,
             product_type="tshirt", speed=3.0, dsr=0.05):
    p = _product(session, n, tags)
    p.title, p.shop_name, p.price, p.product_type = title or f"t{n}", shop, price, product_type
    _signal(session, p, status, delta_saves=speed, dsr=dsr)
    return p


def _ids(client, query):
    return sorted(i["product_id"] for i in client.get(f"/api/signals?status=all&{query}").json()["items"])


def test_product_type_price_speed_dsr_and_shop_filters(client, session):
    a = _listing(session, 1, product_type="hoodie", price=35.0, speed=8.0, dsr=0.1, shop="Alpha")
    b = _listing(session, 2, price=15.0, speed=2.0, dsr=0.02, shop="beta")
    session.commit()
    assert _ids(client, "product_type=hoodie") == [a.id]
    assert _ids(client, "min_price=20") == [a.id]
    assert _ids(client, "max_price=20") == [b.id]
    assert _ids(client, "min_speed=5") == [a.id]
    assert _ids(client, "min_dsr=0.05") == [a.id]
    assert _ids(client, "shop=alpha") == [a.id]  # case-insensitive, whole name
    assert client.get("/api/signals?product_type=mug").status_code == 422


def test_occasion_matches_title_or_tags_as_whole_words(client, session):
    title = _listing(session, 1, title="Funny Christmas Cat Shirt")
    tag = _listing(session, 2, tags=["xmas gift", "cat"])
    _listing(session, 3, title="Christmastime vibes")  # not the whole word
    _listing(session, 4, title="Spooky Halloween Tee")
    session.commit()
    assert _ids(client, "occasion=christmas") == [title.id, tag.id]
    assert client.get("/api/signals?occasion=nope").status_code == 422


def test_hide_ip_hides_red_brands_but_not_blank_shirt_names(client, session):
    nfl = _listing(session, 1, title="NFL Sunday Shirt")
    blank = _listing(session, 2, title="Comfort Colors Cat Shirt")
    plain = _listing(session, 3, title="Cat Shirt")
    session.commit()
    assert _ids(client, "") == [nfl.id, blank.id, plain.id]  # labelled, shown by default
    body = client.get("/api/signals?status=all&hide_ip=true").json()
    assert sorted(i["product_id"] for i in body["items"]) == [blank.id, plain.id]
    assert sum(body["counts"].values()) == 2


def test_per_shop_keeps_the_best_listings_of_each_shop(client, session):
    a1 = _listing(session, 1, shop="A", speed=9.0)
    a2 = _listing(session, 2, shop="A", speed=7.0)
    _listing(session, 3, shop="A", speed=5.0)
    b1 = _listing(session, 4, shop="B", speed=1.0)
    session.commit()
    body = client.get("/api/signals?status=all&per_shop=2").json()
    assert [i["product_id"] for i in body["items"]] == [a1.id, a2.id, b1.id]
    assert body["total"] == 3
