"""Pinterest Trends (US): rising search terms from the public trends.pinterest.com site (not an official API)."""

import asyncio
from datetime import date
from typing import Any

import httpx

from app.analysis.pinterest import PinterestConfig, load_pinterest_config
from app.connectors.base import ConnectorError, NormalizedBatch, NormalizedSignal, RawBatch
from app.connectors.google_suggest import USER_AGENT
from app.connectors.http import RateLimiter, Sleep, request_with_retry

BASE_URL = "https://trends.pinterest.com"
TERMS_PER_CALL = 100  # the site's maximum; 200 returns {}
CHANGES = (("wow", "wow_change"), ("mom", "mom_change"), ("yoy", "yoy_change"))


def pinterest_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(headers={"User-Agent": USER_AGENT}, timeout=20.0)


async def get_json(
    client: httpx.AsyncClient, path: str, params: dict[str, Any], *, limiter: RateLimiter, sleep: Sleep
) -> Any:
    response = await request_with_retry(client, "GET", BASE_URL + path, params=params, limiter=limiter, sleep=sleep)
    try:
        return response.json()
    except ValueError as exc:
        raise ConnectorError(f"invalid JSON from {path}") from exc


class PinterestTrendsConnector:
    name = "pinterest_trends"
    kind = "trend"
    source = "pinterest"  # trend_signals.source (the scan run keeps the connector name)

    def __init__(self, *, config: PinterestConfig | None = None, sleep: Sleep = asyncio.sleep) -> None:
        self._config = config or load_pinterest_config()
        self._sleep = sleep
        self._limiter = RateLimiter(1.0, sleep=sleep)

    def enabled(self) -> bool:
        return self._config.enabled

    async def fetch(self, keywords: list[str]) -> RawBatch:
        """Seed keywords are not used: the lists are country-wide."""
        payloads: list[dict[str, Any]] = []
        errors: list[str] = []
        async with pinterest_client() as client:
            try:
                data_date = str((await self._get(client, "/latest_available_date/", {}))["date"])
                date.fromisoformat(data_date)
            except (ConnectorError, KeyError, TypeError, ValueError) as exc:
                return RawBatch(source=self.name, payloads=[], errors=[f"latest date: {exc}"])
            for preset in self._config.presets:
                params = {
                    "country": "US", "endDate": data_date, "lookbackWindow": 2, "rankingMethod": 3,
                    "trendsPreset": preset, "numTermsToReturn": TERMS_PER_CALL,
                }
                try:
                    values = (await self._get(client, "/top_trends_filtered/", params))["values"]
                except (ConnectorError, KeyError, TypeError) as exc:
                    errors.append(f"preset {preset}: {exc!r}")
                    continue
                payloads.append({"preset": preset, "data_date": data_date, "values": values})
        return RawBatch(source=self.name, payloads=payloads, errors=errors)

    async def _get(self, client: httpx.AsyncClient, path: str, params: dict[str, Any]) -> Any:
        return await get_json(client, path, params, limiter=self._limiter, sleep=self._sleep)

    def normalize(self, raw: RawBatch, today: date) -> NormalizedBatch:
        """One set of rows per term (a term in several presets has the same numbers), dated the scan day:
        Pinterest's weekly data lags a few days, recorded as lag_days."""
        batch = NormalizedBatch()
        seen: set[str] = set()
        for payload in raw.payloads:
            lag = float((today - date.fromisoformat(payload["data_date"])).days)
            for item in payload.get("values") or []:
                term = " ".join(str(item.get("term") or "").lower().split())
                if not term or term in seen:
                    continue
                seen.add(term)
                metrics = [(m, (item.get(key) or {}).get("value")) for m, key in CHANGES] + [("lag_days", lag)]
                batch.signals.extend(
                    NormalizedSignal(
                        keyword=term, source=self.source, metric=m, value=float(v), date=today, origin="discovered"
                    )
                    for m, v in metrics
                    if isinstance(v, int | float) and not isinstance(v, bool)
                )
        return batch
