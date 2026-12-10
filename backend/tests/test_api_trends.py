from datetime import date, datetime, timedelta

import pytest

from app.keywords import get_or_create_keyword
from app.models import KeywordRelation, KeywordScore, Seed, TrendSignal

TODAY = date(2026, 10, 5)


@pytest.fixture
def data(session):
    nurse = get_or_create_keyword(session, "nurse")
    nurse.first_seen_at = datetime(2026, 8, 1)
    gift = get_or_create_keyword(session, "nurse gift", origin="discovered", has_parent=True)
    gift.first_seen_at = datetime(2026, 10, 3)
    news = get_or_create_keyword(session, "braves dodgers game", origin="discovered")
    session.add(Seed(keyword="nurse"))
    session.add(
        KeywordRelation(parent_id=nurse.id, child_id=gift.id, source="etsy_tags", last_seen=TODAY)
    )
    scored = (
        (nurse, 80.0, ["etsy"]),
        (gift, 60.0, ["etsy_tags"]),
        (news, 90.0, ["google_daily"]),
    )
    for kw, score, sources in scored:
        session.add(
            KeywordScore(
                keyword_id=kw.id, date=TODAY, score=score, demand=0.5, momentum=None,
                competition=None, growth=None, sources_rising=0, sources=sources,
            )
        )
    session.add(
        KeywordScore(
            keyword_id=nurse.id, date=TODAY - timedelta(days=1), score=70.0,
            sources_rising=0, sources=["etsy"],
        )
    )
    session.add(
        KeywordScore(
            keyword_id=nurse.id, date=TODAY - timedelta(days=40), score=1.0,
            sources_rising=0, sources=["etsy"],
        )
    )
    session.add_all([
        TrendSignal(keyword_id=nurse.id, source="etsy", metric="views_per_day",
                    value=5.0, date=TODAY - timedelta(days=1)),
        TrendSignal(keyword_id=nurse.id, source="etsy", metric="views_per_day",
                    value=7.0, date=TODAY),
        TrendSignal(keyword_id=nurse.id, source="etsy", metric="listing_count_tshirt",
                    value=1000.0, date=TODAY),
        TrendSignal(keyword_id=nurse.id, source="etsy", metric="views_per_day",
                    value=1.0, date=TODAY - timedelta(days=45)),
        TrendSignal(keyword_id=nurse.id, source="amazon", metric="title_phrase_count",
                    value=3.0, date=TODAY),  # retired source: never charted
    ])
    session.commit()
    return {"nurse": nurse.id, "gift": gift.id, "news": news.id}


def test_empty_when_no_scores(client):
    assert client.get("/api/trends").json() == {"date": None, "items": []}


def test_lists_latest_scores_pod_only_by_default(client, data):
    body = client.get("/api/trends?group=false").json()
    assert body["date"] == "2026-10-05"
    assert [i["keyword"] for i in body["items"]] == ["nurse", "nurse gift"]
    nurse, gift = body["items"]
    assert nurse["is_seed"] is True and nurse["is_new"] is False
    assert nurse["sparkline"] == [70.0, 80.0]
    assert gift["is_seed"] is False and gift["is_new"] is True
    assert gift["origin"] == "discovered"


def test_filters(client, data):
    all_items = client.get("/api/trends?pod_only=false&group=false").json()["items"]
    assert [i["keyword"] for i in all_items] == ["brave dodger game", "nurse", "nurse gift"]
    by_source = client.get("/api/trends?source=etsy_tags").json()["items"]
    assert [i["keyword"] for i in by_source] == ["nurse gift"]
    by_origin = client.get("/api/trends?origin=seed&group=false").json()["items"]
    assert [i["keyword"] for i in by_origin] == ["nurse"]
    assert len(client.get("/api/trends?limit=1").json()["items"]) == 1


def test_groups_keywords_with_the_same_idea(client, data, session):
    for text, score in (("comfort color tee", 95.0), ("nurse shirt", 50.0)):
        kw = get_or_create_keyword(session, text, origin="discovered")
        session.add(KeywordScore(keyword_id=kw.id, date=TODAY, score=score, sources_rising=0, sources=["etsy_signals"]))
    session.commit()
    items = client.get("/api/trends").json()["items"]
    # "comfort color tee" is only generic words: dropped; "nurse gift" / "nurse shirt" fold into "nurse"
    assert [(i["keyword"], i["variants"]) for i in items] == [("nurse", ["nurse gift", "nurse shirt"])]
    flat = client.get("/api/trends?group=false").json()["items"]
    assert [i["keyword"] for i in flat] == ["comfort color tee", "nurse", "nurse gift", "nurse shirt"]
    assert all(i["variants"] == [] for i in flat)


def test_detail(client, data):
    body = client.get(f"/api/trends/{data['nurse']}").json()
    assert (body["keyword"], body["is_seed"], body["trend"]["score"]) == ("nurse", True, 80.0)
    series = {(s["source"], s["metric"]): s["points"] for s in body["signals"]}
    # 45-day-old point excluded
    assert [p["value"] for p in series[("etsy", "views_per_day")]] == [5.0, 7.0]
    assert ("etsy", "listing_count_tshirt") in series
    assert not any(src == "amazon" for src, _ in series)
    assert body["related"] == [{
        "keyword_id": data["gift"], "keyword": "nurse gift", "relation": "child",
        "source": "etsy_tags", "score": 60.0, "is_pod_relevant": True,
    }]
    child = client.get(f"/api/trends/{data['gift']}").json()
    assert child["related"][0]["relation"] == "parent"
    assert child["related"][0]["keyword"] == "nurse"


def test_detail_404(client):
    assert client.get("/api/trends/999").status_code == 404


def test_trends_competition_and_opportunity_sort(client, session):
    low = get_or_create_keyword(session, "pickleball")
    high = get_or_create_keyword(session, "game day")
    unknown = get_or_create_keyword(session, "hockey mom")
    for kw, score, demand, momentum, comp in (
        (low, 50.0, 0.8, 0.8, 0.2), (high, 90.0, 0.9, 0.9, 0.9), (unknown, 70.0, 0.9, None, None),
    ):
        session.add(KeywordScore(keyword_id=kw.id, date=TODAY, score=score, demand=demand, momentum=momentum,
                                 competition=comp, sources_rising=0, sources=["etsy"]))
    session.add_all([
        TrendSignal(keyword_id=low.id, source="etsy", metric="listing_count_tshirt", value=30989, date=TODAY),
        TrendSignal(keyword_id=high.id, source="etsy", metric="listing_count_tshirt", value=9000,
                    date=TODAY - timedelta(days=8)),  # too old
        TrendSignal(keyword_id=high.id, source="etsy", metric="listing_count_tshirt", value=445597,
                    date=TODAY - timedelta(days=1)),
    ])
    session.commit()

    items = client.get("/api/trends?sort=opportunity").json()["items"]
    assert [i["keyword"] for i in items] == ["pickleball", "game day", "hockey mom"]
    assert items[0]["opportunity"] == 64.0 and items[0]["competition_level"] == "medium"
    assert items[0]["listing_count"] == 30989
    assert items[1]["listing_count"] == 445597 and items[1]["competition_level"] == "high"
    assert items[2]["opportunity"] is None and items[2]["listing_count"] is None
    default = client.get("/api/trends").json()["items"]
    assert [i["keyword"] for i in default] == ["game day", "hockey mom", "pickleball"]


def _pin(session, text, day, **metrics):
    kw = get_or_create_keyword(session, text, origin="discovered")
    for metric, value in metrics.items():
        session.add(TrendSignal(keyword_id=kw.id, source="pinterest", metric=metric, value=value, date=day))
    return kw


def test_pinterest_tab(client, session):
    day = date(2026, 12, 10)
    _pin(session, "christmas sweatshirt", day, wow=0.1, mom=2.0, yoy=0.5, lag_days=4)
    _pin(session, "dog mom", day, wow=-0.1, mom=0.5, yoy=20.0, lag_days=4)
    _pin(session, "christmas nail", day, wow=0.0, mom=5.0, yoy=0.2, lag_days=4)
    _pin(session, "old term shirt", day - timedelta(days=8), mom=9.0, lag_days=3)  # older than a week
    looked = _pin(session, "nurse shirt", day - timedelta(days=2), wow=0.0, mom=0.3, lag_days=2)
    _pin(session, "nurse shirt", day - timedelta(days=5), mom=8.0, yoy=50.0, lag_days=1)  # replaced by the newer read
    _pin(session, "teacher shirt", day, lookup_miss=1.0)
    session.commit()
    body = client.get("/api/trends/pinterest").json()
    assert (body["date"], body["week_end"]) == ("2026-12-10", "2026-12-06")
    # nail: not fit for apparel; old term: stale; teacher: Pinterest doesn't know it
    assert [i["keyword"] for i in body["items"]] == ["christmas sweatshirt", "dog mom", "nurse shirt"]
    assert [i["stage"] for i in body["items"]] == ["rising", "emerging", "rising"]
    assert body["items"][2]["keyword_id"] == looked.id and body["items"][2]["yoy"] is None
    everything = client.get("/api/trends/pinterest?fit_only=false&sort=yoy").json()["items"]
    assert [i["keyword"] for i in everything] == ["dog mom", "christmas sweatshirt", "christmas nail", "nurse shirt"]
    emerging = client.get("/api/trends/pinterest?stage=emerging").json()["items"]
    assert [i["keyword"] for i in emerging] == ["dog mom"]


def test_pinterest_tab_empty(client):
    assert client.get("/api/trends/pinterest").json() == {"date": None, "week_end": None, "items": []}
