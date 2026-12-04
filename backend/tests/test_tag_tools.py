from app.analysis.tag_tools import Corpus, Listing, research_tag, score_tags


def corpus():
    rows = [
        Listing(1, frozenset({"dog mom", "dog lover gift", "funny dog"}), True),
        Listing(2, frozenset({"dog mom", "dog lover gift"}), True),
        Listing(3, frozenset({"dog mom", "pet portrait"}), False),
        Listing(4, frozenset({"cat mom"}), False),
        Listing(5, frozenset({"cat mom", "disney cat"}), False),
    ]
    return Corpus.build(rows)


def test_score_tags_verdicts_and_total():
    scores, total, suggestions = score_tags(
        ["Dog Mom", "dog moms", "cat mom", "a very long tag that etsy refuses", "disney cat", "rare words"],
        corpus(),
        lambda t: "red" if "disney" in t else "green",
    )
    by = {s.tag: s for s in scores}
    assert by["dog mom"].verdict == "good" and by["dog mom"].hot_listings == 2
    assert by["dog moms"].verdict == "replace" and by["dog moms"].duplicate_of == "dog mom"
    assert by["cat mom"].verdict == "weak"  # used, but by no hot listing
    assert by["a very long tag that etsy refuses"].verdict == "replace"
    assert by["disney cat"].verdict == "replace" and "thương hiệu" in by["disney cat"].reason
    assert by["rare words"].verdict == "weak" and by["rare words"].listings == 0
    assert total == round(100 * (1 + 0.4 + 0.4) / 13)
    assert [s["tag"] for s in suggestions] == ["dog lover gift", "funny dog"]


def test_score_tags_keeps_at_most_13():
    scores, _, _ = score_tags([f"tag {i}" for i in range(20)], corpus(), lambda t: "green")
    assert len(scores) == 13


def test_research_tag():
    r = research_tag("Dog Moms", corpus())
    assert r["tag"] == "dog mom" and r["listings"] == 3 and r["hot_listings"] == 2
    assert r["together"][0] == {"tag": "dog lover gift", "listings": 2, "hot_listings": 2}
    assert r["hot_ids"] == [1, 2]
    assert research_tag("nothing", corpus())["lift"] is None
    wider = research_tag("dog", corpus())  # inside "dog mom", "funny dog"… but not "dogs" in another word
    assert wider["listings"] == 3 and {t["tag"] for t in wider["together"]} == {"pet portrait"}


def test_research_tag_lists_every_listing_id():
    assert research_tag("dog mom", corpus())["ids"] == [1, 2, 3]


def test_daily_new_saves_from_consecutive_snapshots():
    from datetime import date

    from app.analysis.tag_tools import daily_new_saves

    d = lambda n: date(2026, 12, n)  # noqa: E731
    points = [
        (1, d(1), 10), (1, d(2), 14), (1, d(3), 20),
        (2, d(2), 5), (2, d(3), 4),  # a drop (unsaved) counts as 0, the listing still counts
        (3, d(1), 7), (3, d(3), 9),  # a missed day: the 2 saves land on 03/12
    ]
    assert daily_new_saves(points) == [
        {"date": d(2), "new_saves": 4, "listings": 1},
        {"date": d(3), "new_saves": 8, "listings": 3},
    ]
    assert daily_new_saves([]) == []


def test_build_titles_follow_etsy_shape():
    from app.analysis.tag_tools import ETSY_TITLE_CHARS, build_titles

    titles = build_titles("dog mom", ["dog lover gift", "funny dog", "pet lover", "mothers day gift"], "tshirt")
    assert titles[0] == "Dog Mom Shirt, Dog Lover Gift, Funny Dog Tee, Pet Lover, Mothers Day Gift"
    assert len(titles) == 3 and len(set(titles)) == 3
    assert all(len(t) <= ETSY_TITLE_CHARS for t in titles)
    assert build_titles("dog mom", [], "sweatshirt") == ["Dog Mom Sweatshirt, Dog Mom Crewneck, Dog Mom Gift"]
    long = build_titles("x" * 60, ["y" * 50, "z" * 50, "w" * 50], "hoodie")
    assert all(len(t) <= ETSY_TITLE_CHARS for t in long)
