from app.analysis.ip_check import IpIndex, tokens


def _index():
    return IpIndex(
        terms={"red": {"league": ["NFL", "Super Bowl"], "brand": ["Comfort Colors"], "celebrity": ["Taylor Swift"]},
               "yellow": {"slogan": ["Who Dey", "dog mom"]}},
    )


def test_levels_and_hits():
    idx = _index()
    assert idx.check("hockey mom shirt") == {"level": "green", "hits": []}
    r = idx.check("Funny NFL football mom")
    assert r["level"] == "red" and r["hits"] == [{"term": "nfl", "category": "league", "level": "red"}]
    assert idx.check("super bowls party")["level"] == "red"  # plural
    assert idx.check("comfort colors tee")["hits"][0]["category"] == "brand"
    assert idx.check("who dey shirt")["level"] == "yellow"


def test_worst_level_wins_and_no_duplicates():
    r = _index().check("Taylor Swift NFL dog mom NFL")
    assert r["level"] == "red"
    assert [h["term"] for h in r["hits"]] == ["taylor swift", "nfl", "dog mom"]


def test_tokens():
    assert tokens("Taylor Swift's Shirts") == ["taylor", "swift", "shirt"]
    assert tokens("Ken Griffey Jr") == ["ken", "griffey"]
