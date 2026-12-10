import json
from datetime import date
from pathlib import Path

import httpx
import respx

from app.analysis.pinterest import PinterestConfig
from app.connectors.base import RawBatch
from app.connectors.pinterest_trends import BASE_URL, PinterestTrendsConnector

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "pinterest" / "top_trends.json").read_text())
TODAY = date(2026, 12, 10)


async def no_sleep(_s: float) -> None:
    return None


def connector(presets=(3, 4)):
    return PinterestTrendsConnector(config=PinterestConfig(presets=presets), sleep=no_sleep)


def mock_date(response=None):
    respx.get(f"{BASE_URL}/latest_available_date/").mock(
        return_value=response or httpx.Response(200, json={"date": "2026-12-06"})
    )


@respx.mock
async def test_fetch_reads_date_then_each_preset():
    mock_date()
    route = respx.get(f"{BASE_URL}/top_trends_filtered/").mock(return_value=httpx.Response(200, json=FIXTURE))
    raw = await connector().fetch([])
    assert raw.errors == [] and [p["preset"] for p in raw.payloads] == [3, 4]
    assert all(p["data_date"] == "2026-12-06" for p in raw.payloads)
    params = route.calls[0].request.url.params
    assert (params["country"], params["endDate"], params["numTermsToReturn"], params["trendsPreset"]) == (
        "US", "2026-12-06", "100", "3"
    )


@respx.mock
async def test_failed_preset_is_a_partial_error():
    mock_date()
    respx.get(f"{BASE_URL}/top_trends_filtered/").mock(
        side_effect=[httpx.Response(200, json=FIXTURE), httpx.Response(200, json={})]
    )
    raw = await connector().fetch([])
    assert len(raw.payloads) == 1 and "preset 4" in raw.errors[0]


@respx.mock
async def test_no_date_fails_the_run():
    mock_date(httpx.Response(403))
    raw = await connector().fetch([])
    assert raw.payloads == [] and raw.errors


def test_normalize_dedupes_terms_and_records_lag():
    payload = {"preset": 4, "data_date": "2026-12-06", "values": FIXTURE["values"]}
    raw = RawBatch(source="pinterest_trends", payloads=[payload, {**payload, "preset": 3}])
    signals = PinterestTrendsConnector(config=PinterestConfig()).normalize(raw, TODAY).signals
    first = FIXTURE["values"][0]
    mine = {s.metric: s.value for s in signals if s.keyword == first["term"]}
    assert mine == {
        "wow": first["wow_change"]["value"], "mom": first["mom_change"]["value"],
        "yoy": first["yoy_change"]["value"], "lag_days": 4.0,
    }
    assert len(signals) == 4 * len(FIXTURE["values"])  # once per term, not per preset
    assert all((s.source, s.origin, s.date, s.parent) == ("pinterest", "discovered", TODAY, None) for s in signals)
