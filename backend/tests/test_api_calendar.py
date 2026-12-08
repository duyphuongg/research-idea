from datetime import date

from app.analysis.us_calendar import Occurrence, load_calendar
from app.keywords import get_or_create_keyword
from app.models import KeywordScore, Seed
from app.services.calendar_ideas import seed_ideas

TODAY = "2026-10-05"
T7 = "2026-10-07"


def score(session, kw, value, day=date(2026, 10, 5)):
    session.add(
        KeywordScore(keyword_id=kw.id, date=day, score=value, sources_rising=0, sources=["etsy"])
    )


def test_calendar_lists_upcoming_events_with_phases(client):
    body = client.get(f"/api/calendar?today={TODAY}").json()
    assert body["today"] == TODAY and body["fulfillment_days"] == 10
    keys = [e["key"] for e in body["events"]]
    assert keys[:8] == [
        "childhood_cancer_awareness_month",
        "suicide_prevention_month",
        "hispanic_heritage_month",
        "breast_cancer_awareness",
        "bullying_prevention_month",
        "down_syndrome_awareness_month",
        "halloween",
        "dia_de_los_muertos",
    ]
    halloween = next(e for e in body["events"] if e["key"] == "halloween")
    assert (halloween["days_until"], halloween["phase"], halloween["ship_by"]) == (
        26,
        "push",
        "2026-10-18",
    )
    assert halloween["phase_label"] == "📈 Đẩy mạnh"
    assert halloween["advice"]
    bf = next(e for e in body["events"] if e["key"] == "black_friday")
    assert (bf["type"], bf["ship_by"], bf["order_by"], bf["phase"]) == ("sale", None, None, "launch")
    assert halloween["order_by"] == "2026-10-18"


def test_days_param_limits_horizon(client):
    keys = [e["key"] for e in client.get(f"/api/calendar?today={TODAY}&days=30").json()["events"]]
    assert keys == [
        "childhood_cancer_awareness_month",
        "suicide_prevention_month",
        "hispanic_heritage_month",
        "breast_cancer_awareness",
        "bullying_prevention_month",
        "down_syndrome_awareness_month",
        "halloween",
        "dia_de_los_muertos",
        "diabetes_awareness_month",  # starts 01/11, inside 30 days
    ]
    assert client.get("/api/calendar?days=0").status_code == 422


def test_seed_ideas_and_radar_matches(client, session):
    session.add_all([Seed(keyword="nurse"), Seed(keyword="dog mom")])
    nurse_halloween = get_or_create_keyword(
        session, "halloween nurse", origin="discovered", has_parent=True
    )
    spooky = get_or_create_keyword(
        session, "spooky dog mom", origin="discovered", has_parent=True
    )
    other = get_or_create_keyword(session, "nurse gift", origin="discovered", has_parent=True)
    score(session, nurse_halloween, 50.9)
    score(session, spooky, 61.0)
    score(session, other, 70.0)
    session.commit()

    events = client.get(f"/api/calendar?today={TODAY}").json()["events"]
    halloween = next(e for e in events if e["key"] == "halloween")
    ideas = {i["keyword"]: i for i in halloween["seed_ideas"]}
    assert set(ideas) == {"halloween nurse", "halloween dog mom"}
    assert ideas["halloween nurse"]["score"] == 50.9
    assert ideas["halloween nurse"]["keyword_id"] == nurse_halloween.id
    assert ideas["halloween dog mom"]["keyword_id"] is None
    assert ideas["halloween dog mom"]["is_seed"] is False
    assert [m["keyword"] for m in halloween["radar_matches"]] == [
        "spooky dog mom",
        "halloween nurse",
    ]


def test_seed_idea_templates_and_cross_seeds(client, session):
    session.add_all(
        [Seed(keyword="nurse"), Seed(keyword="dog mom"), Seed(keyword="old", active=False)]
    )
    session.commit()
    events = {e["key"]: e for e in client.get(f"/api/calendar?today={TODAY}").json()["events"]}
    defs = load_calendar().events
    for key in ("nurses_week", "teacher_appreciation_week"):
        defn = next(d for d in defs if d.key == key)
        occ = Occurrence(event=defn, start=date(2026, 5, 4), end=date(2026, 5, 8))
        assert seed_ideas(session, occ, {}) == []
    assert [i["keyword"] for i in events["black_friday"]["seed_ideas"]] == [
        "nurse christmas gift",
        "dog mom christmas gift",
    ]
    assert [i["keyword"] for i in events["sale_11_11"]["seed_ideas"]] == [
        "nurse gift",
        "dog mom gift",
    ]
    assert [i["keyword"] for i in events["halloween"]["seed_ideas"]] == [
        "halloween nurse",
        "halloween dog mom",
    ]


def test_is_seed_only_for_active_seed_text(client, session):
    session.add_all(
        [
            Seed(keyword="ghost"),
            Seed(keyword="Halloween  Ghost", active=False),
            Seed(keyword="nurse"),
            Seed(keyword="Halloween Nurse"),
        ]
    )
    session.commit()
    events = {e["key"]: e for e in client.get(f"/api/calendar?today={TODAY}").json()["events"]}
    ideas = {i["keyword"]: i["is_seed"] for i in events["halloween"]["seed_ideas"]}
    assert ideas["halloween ghost"] is False  # matching seed is inactive
    assert ideas["halloween nurse"] is True  # case-insensitive match of active seed


def test_seed_whose_tokens_are_within_lead_is_skipped(client, session):
    session.add_all([Seed(keyword="halloween"), Seed(keyword="witch")])
    session.commit()
    events = {e["key"]: e for e in client.get(f"/api/calendar?today={TODAY}").json()["events"]}
    assert [i["keyword"] for i in events["halloween"]["seed_ideas"]] == ["halloween witch"]


def test_seed_pollution_and_duplicates(client, session):
    session.add_all(
        [Seed(keyword="halloween nurse"), Seed(keyword="nurse"), Seed(keyword="dog mom"),
         Seed(keyword="nurse gift")]
    )
    session.commit()
    events = {e["key"]: e for e in client.get(f"/api/calendar?today={T7}").json()["events"]}
    ideas = events["halloween"]["seed_ideas"]
    assert [i["keyword"] for i in ideas] == ["halloween nurse", "halloween dog mom"]
    assert ideas[0]["is_seed"] is True
    for e in events.values():
        for i in e["seed_ideas"]:
            assert "halloween halloween" not in i["keyword"]
            assert "thanksgiving halloween" not in i["keyword"]
            assert "gift gift" not in i["keyword"]
    assert [i["keyword"] for i in events["sale_11_11"]["seed_ideas"]] == [
        "nurse gift", "dog mom gift"
    ]


def test_peak_order_by_advice_via_api(client):
    events = {e["key"]: e for e in client.get(f"/api/calendar?today={T7}").json()["events"]}
    bca = events["breast_cancer_awareness"]
    assert bca["phase"] == "peak" and bca["order_by"] == "2026-10-18"
    assert bca["advice"].startswith("Vẫn kịp")
    hh = events["hispanic_heritage_month"]
    assert hh["order_by"] == "2026-10-02" and not hh["advice"].startswith("Vẫn kịp")


def test_topic_matches_from_latest_topics(client, session):
    from app.models import TopicSnapshot

    def topic(key, rank, aliases=(), ip="green", day=date(2026, 10, 1)):
        session.add(TopicSnapshot(date=day, key=key, rank=rank, aliases=list(aliases), listings=9, shops=5,
                                  rising=3, gain_7d=40, prev_gain_7d=None, score=3.0 - rank / 10,
                                  product_ids=[], ip_level=ip))

    topic("retro halloween", 1)
    topic("spooky teacher", 2)
    topic("disney halloween", 3, ip="red")
    topic("gingham", 4, aliases=["halloween gingham"])
    topic("old halloween", 1, day=date(2026, 9, 1))  # not the latest date
    session.commit()
    events = client.get("/api/calendar?days=60&today=2026-10-01").json()["events"]
    halloween = next(e for e in events if e["key"] == "halloween")
    assert [t["key"] for t in halloween["topic_matches"]] == ["retro halloween", "spooky teacher", "gingham"]


def test_next_up_only_for_peak_cutoff_and_after(client):
    events = client.get("/api/calendar?today=2026-12-26&days=60").json()["events"]
    christmas = next(e for e in events if e["key"] == "christmas")
    assert christmas["phase"] == "after"
    assert christmas["next_up"]["key"] == "new_year" and christmas["next_up"]["start"] == "2027-01-01"
    assert christmas["next_up"]["phase_label"]
    upcoming = next(e for e in events if e["key"] == "valentines")
    assert upcoming["next_up"] is None
    # The next event is found beyond the requested horizon.
    far = client.get("/api/calendar?today=2026-12-26&days=1").json()["events"]
    assert next(e for e in far if e["key"] == "christmas")["next_up"]["key"] == "new_year"


def test_hot_combos_list_what_selling_event_listings_pair_with():
    from app.analysis.tag_tools import Corpus, Listing
    from app.services.calendar_ideas import hot_combos

    defn = next(e for e in load_calendar().events if e.key == "christmas")
    occ = Occurrence(event=defn, start=date(2026, 12, 25), end=date(2026, 12, 25))
    c = Corpus.build([
        Listing(1, frozenset({"christmas cat shirt", "nurse", "gift for her", "merry"}), True),
        Listing(2, frozenset({"xmas sweater", "cat lover", "nurse", "merry"}), True),
        Listing(3, frozenset({"christmas dog", "nurse"}), False),  # not selling: ignored
        Listing(4, frozenset({"halloween", "cat", "nurse"}), True),  # not tagged with the event
        Listing(5, frozenset({"cat"}), True),
    ])  # "merry" is only on Christmas listings: another word for the event, not a pairing
    matched, combos = hot_combos(occ, c, frozenset({"shirt", "sweater", "gift", "for", "her", "lover"}))
    assert matched == 2
    assert [(x.tag, x.listings) for x in combos] == [("cat", 2), ("nurse", 2)]


def test_occasions_next_first_without_sales(client):
    rows = client.get("/api/calendar/occasions?today=2026-12-08").json()
    keys = [r["key"] for r in rows]
    assert keys[0] == "christmas" and "sale_12_12" not in keys and len(keys) == len(set(keys))
    assert "diabetes_awareness_month" in keys[-3:]  # November: just ended, listed as next year's


def test_sales_have_no_hot_combos():
    from app.analysis.tag_tools import Corpus, Listing
    from app.services.calendar_ideas import hot_combos

    defn = next(e for e in load_calendar().events if e.key == "black_friday")
    occ = Occurrence(event=defn, start=date(2026, 11, 14), end=date(2026, 11, 30))
    c = Corpus.build([Listing(1, frozenset({"christmas gift", "cat"}), True), Listing(2, frozenset({"gift", "cat"}), True)])
    assert hot_combos(occ, c, frozenset({"gift"})) == (0, [])
