from datetime import date, timedelta

import httpx
import respx
from sqlalchemy import select

from app.analysis.pinterest import PinterestConfig
from app.connectors.pinterest_trends import BASE_URL
from app.keywords import get_or_create_keyword
from app.models import KeywordScore, ScanRun, Seed, TrendSignal
from app.pipeline.pinterest_lookup import parse_metrics, pick_keywords, run_pinterest_lookup

TODAY = date(2026, 12, 10)


async def no_sleep(_s: float) -> None:
    return None


def _score(session, kw, score, day=TODAY - timedelta(days=1)):
    session.add(KeywordScore(keyword_id=kw.id, date=day, score=score, sources_rising=0, sources=["etsy"]))


def test_parse_metrics_keeps_known_terms():
    items = [
        {"term": "Funny Shirts", "growth_rates": {"wow_change": 0, "mom_change": 0.3, "yoy_change": None}},
        {"term": "nothing known", "growth_rates": {}},
    ]
    assert parse_metrics(items, 4.0) == {"funny shirts": {"wow": 0.0, "mom": 0.3, "lag_days": 4.0}}


def test_pick_keywords_seeds_first_then_best_scored(session):
    seed = get_or_create_keyword(session, "nurse")
    session.add(Seed(keyword="nurse"))
    top = get_or_create_keyword(session, "dog mom shirt", origin="discovered")
    low = get_or_create_keyword(session, "cat mom shirt", origin="discovered")
    news = get_or_create_keyword(session, "braves dodgers game", origin="discovered")  # not apparel
    looked = get_or_create_keyword(session, "teacher shirt", origin="discovered")
    missed = get_or_create_keyword(session, "fishing shirt", origin="discovered")
    for kw, score in ((top, 90), (low, 50), (news, 99), (looked, 80), (missed, 70)):
        _score(session, kw, score)
    session.add(TrendSignal(keyword_id=looked.id, source="pinterest", metric="mom", value=0.1,
                            date=TODAY - timedelta(days=2)))  # looked up 2 days ago
    session.add(TrendSignal(keyword_id=missed.id, source="pinterest", metric="lookup_miss", value=1,
                            date=TODAY - timedelta(days=5)))  # unknown to Pinterest 5 days ago
    session.commit()
    assert pick_keywords(session, TODAY, 10) == [(seed.id, "nurse"), (top.id, "dog mom shirt"),
                                                 (low.id, "cat mom shirt")]
    assert pick_keywords(session, TODAY, 2) == [(seed.id, "nurse"), (top.id, "dog mom shirt")]


@respx.mock
async def test_lookup_stores_growth_and_misses(session_factory, session):
    found = get_or_create_keyword(session, "dog mom shirt", origin="discovered")
    unknown = get_or_create_keyword(session, "rare niche shirt", origin="discovered")
    _score(session, found, 90)
    _score(session, unknown, 80)
    session.commit()
    respx.get(f"{BASE_URL}/latest_available_date/").mock(return_value=httpx.Response(200, json={"date": "2026-12-06"}))
    route = respx.get(f"{BASE_URL}/metrics/").mock(return_value=httpx.Response(200, json=[
        {"term": "dog mom shirt", "growth_rates": {"wow_change": 0, "mom_change": 0.3, "yoy_change": None},
         "counts": [{"count": 81, "date": "2026-12-06"}]},
    ]))
    run_id = await run_pinterest_lookup(session_factory, TODAY, config=PinterestConfig(), sleep=no_sleep)
    assert route.calls[0].request.url.params["terms"] == "dog mom shirt,rare niche shirt"
    assert route.calls[0].request.url.params["end_date"] == "2026-12-06"
    with session_factory() as s:
        rows = {(r.keyword_id, r.metric): r.value for r in s.scalars(select(TrendSignal))}
        run = s.get(ScanRun, run_id)
    assert rows == {
        (found.id, "wow"): 0.0, (found.id, "mom"): 0.3, (found.id, "lag_days"): 4.0,
        (unknown.id, "lookup_miss"): 1.0,
    }
    assert (run.source, run.status, run.records) == ("pinterest_lookup", "ok", 1)


@respx.mock
async def test_lookup_blocked_fails_the_run(session_factory, session):
    _score(session, get_or_create_keyword(session, "dog mom shirt", origin="discovered"), 90)
    session.commit()
    respx.get(f"{BASE_URL}/latest_available_date/").mock(return_value=httpx.Response(403))
    run_id = await run_pinterest_lookup(session_factory, TODAY, config=PinterestConfig(), sleep=no_sleep)
    with session_factory() as s:
        run = s.get(ScanRun, run_id)
    assert run.status == "failed" and run.error
