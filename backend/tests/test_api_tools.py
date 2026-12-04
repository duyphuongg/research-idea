from datetime import date

from app.models import ListingSignal, Product, ProductSnapshot

D = date(2026, 12, 4)


def add(session, n, tags, status=None, title=None):
    p = Product(source="etsy", external_id=str(n), title=title or f"Shirt {n}", url=f"https://e/{n}",
                product_type="tshirt", tags=tags, price=20.0, currency="USD")
    session.add(p)
    session.flush()
    session.add(ProductSnapshot(product_id=p.id, date=D, favorites=10))
    if status:
        session.add(ListingSignal(product_id=p.id, discovered_on=D, discovery_query="q", status=status,
                                  updated_on=D, age_days=5, momentum=4.0))
    return p


def test_tag_score_and_research(client, session):
    add(session, 1, ["Dog Mom", "Dog Lover Gift"], "super_breakout")
    add(session, 2, ["dog mom", "funny dog"], "steady_grower")
    add(session, 3, ["dog mom"])
    session.commit()

    assert client.post("/api/tools/tag-score", json={"tags": [" "]}).status_code == 422
    body = client.post("/api/tools/tag-score", json={"tags": ["dog moms", "nfl dog"]}).json()
    assert body["listings_total"] == 3
    verdicts = {t["tag"]: t["verdict"] for t in body["tags"]}
    assert verdicts == {"dog moms": "good", "nfl dog": "replace"}
    assert [s["tag"] for s in body["suggestions"]] == ["dog lover gift", "funny dog"]

    r = client.get("/api/tools/tag", params={"tag": "Dog Mom"}).json()
    assert r["listings"] == 3 and r["hot_listings"] == 2 and r["ip_level"] == "yellow"  # "dog mom" is a yellow slogan in ip_terms.yaml
    assert [h["id"] for h in r["hot"]] == [1, 2] and r["hot"][0]["speed"] == 4.0
    assert r["title_phrases"] == ["dog lover gift", "funny dog"]
    assert r["titles"][0].startswith("Dog Mom") and all(len(t) <= 140 for t in r["titles"])
    assert r["trend"] == []  # a single scan day has no rise to measure yet


def test_tag_research_trend(client, session):
    from datetime import timedelta
    p = add(session, 1, ["cat mom"])
    session.add(ProductSnapshot(product_id=p.id, date=D + timedelta(days=1), favorites=15))
    session.commit()
    r = client.get("/api/tools/tag", params={"tag": "cat mom"}).json()
    assert r["trend"] == [{"date": str(D + timedelta(days=1)), "new_saves": 5, "listings": 1}]


def test_tag_sets_crud(client):
    assert client.get("/api/tools/tag-sets").json() == []
    r = client.post("/api/tools/tag-sets", json={"name": " Dog mom ", "tags": ["dog mom", " ", "dog lover gift"]})
    assert r.status_code == 201 and r.json()["name"] == "Dog mom" and r.json()["tags"] == ["dog mom", "dog lover gift"]
    sid = r.json()["id"]
    assert client.post("/api/tools/tag-sets", json={"name": "x", "tags": ["t"] * 14}).status_code == 422
    r = client.put(f"/api/tools/tag-sets/{sid}", json={"name": "Dog mom v2", "tags": ["dog mom"]})
    assert r.json()["tags"] == ["dog mom"]
    assert client.put("/api/tools/tag-sets/999", json={"name": "x", "tags": []}).status_code == 404
    assert [s["name"] for s in client.get("/api/tools/tag-sets").json()] == ["Dog mom v2"]
    assert client.delete(f"/api/tools/tag-sets/{sid}").status_code == 204
    assert client.get("/api/tools/tag-sets").json() == []
