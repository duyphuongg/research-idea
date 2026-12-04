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
