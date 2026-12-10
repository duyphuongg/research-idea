# Pinterest Trends Source Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pull US rising search terms from trends.pinterest.com every scan, score them with the other keyword sources, and list them in a "Pinterest đang tăng" tab on the Trends page.

**Architecture:** A new trend connector (`pinterest_trends`) writes `trend_signals` rows (`source="pinterest"`, metrics `wow`/`mom`/`yoy`/`lag_days`, dated the scan day). Scoring treats `mom` as Pinterest's primary metric and takes growth from it directly. A pure `pinterest_stage()` labels the lifecycle; `GET /api/trends/pinterest` pivots the latest rows for the tab.

**Tech Stack:** FastAPI + SQLAlchemy 2 + httpx/respx (backend), Next.js 16 + React 19 + Tailwind 4 (frontend).

Spec: `docs/superpowers/specs/2026-12-10-pinterest-trends-design.md`.

## Global Constraints
- UI copy and `backend/config/*.yaml` comments in Vietnamese; code, comments and docs in English.
- Missing data shows `—`, never 0. IP terms are labelled 🔴, never hidden.
- Never write to `backend/data/radar.db`; preview with the `preview-on-db-copy` skill. Never run `next build` locally.
- Tests: `cd backend && .venv/bin/pytest -q`; frontend: `cd frontend && npx tsc --noEmit -p . && npm run lint`.
- No new migration (reuses `keywords` / `trend_signals`).
- Commit/push only at the end, as one feature commit (the user approved commit + push of this feature).

---

### Task 1: Config + lifecycle stage (pure)

**Files:**
- Create: `backend/config/pinterest.yaml`
- Create: `backend/app/analysis/pinterest.py`
- Test: `backend/tests/test_pinterest_analysis.py`

**Interfaces:**
- Produces: `PinterestConfig(enabled: bool, presets: tuple[int, ...], emerging_yoy: float, rising_mom: float)`,
  `load_pinterest_config() -> PinterestConfig`, `pinterest_stage(wow, mom, yoy, cfg) -> Stage | None` where
  `Stage = Literal["emerging", "rising", "peak", "cooling", "stable"]`.

- [ ] **Step 1: Write the failing test** (`backend/tests/test_pinterest_analysis.py`)

```python
import pytest

from app.analysis.pinterest import PinterestConfig, load_pinterest_config, pinterest_stage

CFG = PinterestConfig()


@pytest.mark.parametrize(
    "wow,mom,yoy,expected",
    [
        (0.1, 0.5, 20.0, "emerging"),  # barely existed a year ago
        (0.0, 0.5, 0.3, "rising"),
        (-0.1, 0.5, 0.3, "peak"),
        (0.2, -0.1, 0.3, "cooling"),
        (0.0, 0.1, 0.3, "stable"),
        (None, None, None, None),
        (None, 0.5, 0.3, "rising"),  # unknown week counts as not falling
    ],
)
def test_stage(wow, mom, yoy, expected):
    assert pinterest_stage(wow, mom, yoy, CFG) == expected


def test_config_file_loads():
    cfg = load_pinterest_config()
    assert cfg.enabled and cfg.presets == (1, 2, 3, 4)
    assert (cfg.emerging_yoy, cfg.rising_mom) == (10.0, 0.2)
```

- [ ] **Step 2: Run** `.venv/bin/pytest -q tests/test_pinterest_analysis.py` → FAIL (module missing).

- [ ] **Step 3: Implement**

`backend/config/pinterest.yaml`:
```yaml
# Pinterest Trends (Mỹ) — từ khoá đang tăng trên Pinterest. Chỉnh tự do.
enabled: true
# Bộ lọc của trang Pinterest Trends, mỗi bộ 100 từ khoá: 1 = tìm nhiều nhất theo tháng, 2 = theo năm,
# 3 = tăng mạnh so với năm trước (từ mới), 4 = tăng mạnh so với tháng trước (theo mùa)
presets: [1, 2, 3, 4]
# Giai đoạn (số là tỉ lệ: 0,2 = +20%, 10 = +1.000%)
emerging_yoy: 10   # tăng ≥ 1.000% so với năm trước = "Mới nổi" (năm ngoái gần như chưa có)
rising_mom: 0.2    # tăng ≥ 20% so với tháng trước: tuần không giảm = "Đang tăng", tuần giảm = "Đỉnh"
```

`backend/app/analysis/pinterest.py`:
```python
"""Pinterest Trends settings and the lifecycle stage of a term (pure)."""

from dataclasses import dataclass
from typing import Literal

from app.config_files import load_dataclass, load_yaml

Stage = Literal["emerging", "rising", "peak", "cooling", "stable"]


@dataclass(frozen=True)
class PinterestConfig:
    enabled: bool = True
    presets: tuple[int, ...] = (1, 2, 3, 4)
    emerging_yoy: float = 10.0
    rising_mom: float = 0.2


def load_pinterest_config() -> PinterestConfig:
    data = load_yaml("pinterest.yaml")
    return load_dataclass(
        PinterestConfig, data, "pinterest.yaml", presets=tuple(int(p) for p in data.get("presets") or ())
    )


def pinterest_stage(wow: float | None, mom: float | None, yoy: float | None, cfg: PinterestConfig) -> Stage | None:
    """Ratios as Pinterest gives them (0.2 = +20%). None when nothing is known."""
    if yoy is not None and yoy >= cfg.emerging_yoy:
        return "emerging"
    if mom is None:
        return None
    if mom < 0:
        return "cooling"
    if mom >= cfg.rising_mom:
        return "peak" if wow is not None and wow < 0 else "rising"
    return "stable"
```
(Check `load_dataclass`'s keyword-override signature in `app/config_files.py`; `load_signals_config` uses it the same way.)

- [ ] **Step 4: Run** → PASS.

### Task 2: Connector

**Files:**
- Create: `backend/app/connectors/pinterest_trends.py`
- Modify: `backend/app/connectors/registry.py` (add to `make_all_connectors`)
- Create: `backend/tests/fixtures/pinterest/top_trends.json` (trimmed real payload, see Step 1)
- Test: `backend/tests/test_pinterest_trends.py`

**Interfaces:**
- Consumes: `load_pinterest_config()` (Task 1).
- Produces: `PinterestTrendsConnector(name="pinterest_trends", kind="trend")`; signals with
  `source="pinterest"`, metrics `wow`, `mom`, `yoy`, `lag_days`, `origin="discovered"`, `date=today`.
  Constants `BASE_URL = "https://trends.pinterest.com"`.

- [ ] **Step 1: Fixture** — save 3 real terms (from a `trendsPreset=4` response fetched on the VPS) to
  `tests/fixtures/pinterest/top_trends.json` as `{"values": [...]}` keeping their real keys
  (`term`, `wow_change`, `mom_change`, `yoy_change`, `normalizedCount`, …).

- [ ] **Step 2: Failing tests** (`backend/tests/test_pinterest_trends.py`)

```python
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


@respx.mock
async def test_fetch_reads_date_then_each_preset():
    respx.get(f"{BASE_URL}/latest_available_date/").mock(return_value=httpx.Response(200, json={"date": "2026-12-06"}))
    route = respx.get(f"{BASE_URL}/top_trends_filtered/").mock(return_value=httpx.Response(200, json=FIXTURE))
    raw = await connector().fetch([])
    assert raw.errors == [] and [p["preset"] for p in raw.payloads] == [3, 4]
    assert all(p["data_date"] == "2026-12-06" for p in raw.payloads)
    params = route.calls[0].request.url.params
    assert (params["country"], params["endDate"], params["numTermsToReturn"]) == ("US", "2026-12-06", "100")


@respx.mock
async def test_failed_preset_is_a_partial_error():
    respx.get(f"{BASE_URL}/latest_available_date/").mock(return_value=httpx.Response(200, json={"date": "2026-12-06"}))
    respx.get(f"{BASE_URL}/top_trends_filtered/").mock(
        side_effect=[httpx.Response(200, json=FIXTURE), httpx.Response(200, json={})]
    )
    raw = await connector().fetch([])
    assert len(raw.payloads) == 1 and "preset 4" in raw.errors[0]


@respx.mock
async def test_no_date_fails_the_run():
    respx.get(f"{BASE_URL}/latest_available_date/").mock(return_value=httpx.Response(403))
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
```

- [ ] **Step 3: Run** → FAIL.

- [ ] **Step 4: Implement** `backend/app/connectors/pinterest_trends.py`

```python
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
        async with httpx.AsyncClient(headers={"User-Agent": USER_AGENT}, timeout=20.0) as client:
            try:
                data_date = (await self._get(client, "/latest_available_date/", {}))["date"]
            except (ConnectorError, KeyError, TypeError) as exc:
                return RawBatch(source=self.name, payloads=[], errors=[f"latest date: {exc!r}"])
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
        response = await request_with_retry(
            client, "GET", BASE_URL + path, params=params, limiter=self._limiter, sleep=self._sleep
        )
        try:
            return response.json()
        except ValueError as exc:
            raise ConnectorError(f"invalid JSON from {path}") from exc

    def normalize(self, raw: RawBatch, today: date) -> NormalizedBatch:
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
                    NormalizedSignal(keyword=term, source=self.source, metric=m, value=float(v), date=today,
                                     origin="discovered")
                    for m, v in metrics
                    if isinstance(v, int | float)
                )
        return batch
```
`registry.py`: import it and append `PinterestTrendsConnector()` to `make_all_connectors`.
The scan's `replace_daily_signals` is not set (rows are keyed by scan date; a rerun overwrites).

- [ ] **Step 5: Run** `.venv/bin/pytest -q tests/test_pinterest_trends.py tests/test_scan.py tests/test_api_settings.py` → PASS (fix any test that counts connectors).

### Task 3: Scoring + blocklist

**Files:**
- Modify: `backend/app/analysis/scoring.py` (`PRIMARY_METRICS`, new `DIRECT_GROWTH`, use in `score_keywords`)
- Modify: `backend/config/pod_filter.yaml` (blocklist)
- Test: `backend/tests/test_scoring.py`, `backend/tests/test_pod_filter.py`

**Interfaces:**
- Produces: `scoring.DIRECT_GROWTH: dict[str, str] = {"pinterest": "mom"}`.

- [ ] **Step 1: Failing tests**

`test_scoring.py`:
```python
def test_pinterest_growth_comes_from_its_month_change():
    from datetime import date
    from app.analysis.scoring import score_keywords

    today = date(2026, 12, 10)
    signals = {
        1: {("pinterest", "mom"): [(today, 3.0)]},  # +300% month on month
        2: {("pinterest", "mom"): [(today, -0.2)]},
    }
    by_id = {r.keyword_id: r for r in score_keywords(signals, today)}
    assert by_id[1].sources == ("pinterest",) and by_id[1].growth == 3.0 and by_id[1].sources_rising == 1
    assert by_id[2].growth == -0.2 and by_id[2].momentum == 0.0
```

`test_pod_filter.py`:
```python
def test_pinterest_non_apparel_terms_blocked():
    from app.analysis.pod_filter import is_pod_relevant

    assert not is_pod_relevant("christmas nail", origin="discovered", has_parent=False)
    assert not is_pod_relevant("christmas wallpaper", origin="discovered", has_parent=False)
    assert is_pod_relevant("christmas sweatshirt", origin="discovered", has_parent=False)
    assert is_pod_relevant("matching christmas outfit", origin="discovered", has_parent=False)
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement**
  - `PRIMARY_METRICS["pinterest"] = "mom"`; `DIRECT_GROWTH = {"pinterest": "mom"}` with comment
    "sources whose primary metric already is a growth ratio (Pinterest gives no comparable volume)".
  - In `score_keywords`: `growth = current if source in DIRECT_GROWTH else series_growth(series, today)`.
  - `pod_filter.yaml` blocklist, with comment `# 10/12/2026 Pinterest: tìm kiếm không phải mẫu áo (từ đã ở dạng số ít)`:
    `nail, nail art, hairstyle, makeup, recipe, wallpaper, diy, craft, preschool, toddler activity, tattoo,
    crochet pattern, decor idea` (discovered keywords are singularised before the check).

- [ ] **Step 4: Run** full backend suite → PASS.

### Task 4: API `GET /api/trends/pinterest`

**Files:**
- Modify: `backend/app/api/schemas.py` (`PinterestTermOut`, `PinterestPage`)
- Modify: `backend/app/api/trends.py` (route declared before `/trends/{keyword_id}`)
- Test: `backend/tests/test_api_trends.py`

**Interfaces:**
- Consumes: `pinterest_stage`, `load_pinterest_config` (Task 1); rows written by Task 2.
- Produces JSON: `{"date": "2026-12-10" | null, "week_end": "2026-12-06" | null, "items": [{"keyword_id", "keyword",
  "is_pod_relevant", "wow", "mom", "yoy", "stage"}]}`; query `stage`, `fit_only` (default true),
  `sort` = `mom` | `yoy` (default `mom`), `limit` 1–500 (default 200).

- [ ] **Step 1: Failing tests** (append to `test_api_trends.py`)

```python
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
    _pin(session, "old term", day - timedelta(days=1), mom=9.0, lag_days=3)
    session.commit()
    body = client.get("/api/trends/pinterest").json()
    assert (body["date"], body["week_end"]) == ("2026-12-10", "2026-12-06")
    assert [i["keyword"] for i in body["items"]] == ["christmas sweatshirt", "dog mom"]  # nail: not fit; old: not latest
    assert [i["stage"] for i in body["items"]] == ["rising", "emerging"]
    everything = client.get("/api/trends/pinterest?fit_only=false&sort=yoy").json()["items"]
    assert [i["keyword"] for i in everything] == ["dog mom", "christmas sweatshirt", "christmas nail"]
    rising = client.get("/api/trends/pinterest?stage=emerging").json()["items"]
    assert [i["keyword"] for i in rising] == ["dog mom"]


def test_pinterest_tab_empty(client):
    assert client.get("/api/trends/pinterest").json() == {"date": None, "week_end": None, "items": []}
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement**

`schemas.py`:
```python
class PinterestTermOut(BaseModel):
    keyword_id: int
    keyword: str
    is_pod_relevant: bool
    wow: float | None
    mom: float | None
    yoy: float | None
    stage: Literal["emerging", "rising", "peak", "cooling", "stable"] | None


class PinterestPage(BaseModel):
    date: date | None  # scan date of the rows shown
    week_end: date | None  # Pinterest's data week
    items: list[PinterestTermOut]
```

`trends.py` (place above `trend_detail`):
```python
@router.get("/trends/pinterest", response_model=PinterestPage)
def pinterest_trends(
    stage: Literal["emerging", "rising", "peak", "cooling", "stable"] | None = None,
    fit_only: bool = True,
    sort: Literal["mom", "yoy"] = "mom",
    limit: int = Query(200, ge=1, le=500),
    session: Session = Depends(get_session),
) -> PinterestPage:
    latest = session.scalar(select(func.max(TrendSignal.date)).where(TrendSignal.source == "pinterest"))
    if latest is None:
        return PinterestPage(date=None, week_end=None, items=[])
    values: dict[int, dict[str, float]] = defaultdict(dict)
    for keyword_id, metric, value in session.execute(
        select(TrendSignal.keyword_id, TrendSignal.metric, TrendSignal.value)
        .where(TrendSignal.source == "pinterest", TrendSignal.date == latest)
    ):
        values[keyword_id][metric] = value
    keywords = {k.id: k for k in session.scalars(select(Keyword).where(Keyword.id.in_(values)))}
    cfg = load_pinterest_config()
    lags = [m["lag_days"] for m in values.values() if "lag_days" in m]
    items = []
    for keyword_id, m in values.items():
        kw = keywords[keyword_id]
        if fit_only and not kw.is_pod_relevant:
            continue
        row_stage = pinterest_stage(m.get("wow"), m.get("mom"), m.get("yoy"), cfg)
        if stage is not None and row_stage != stage:
            continue
        items.append(PinterestTermOut(
            keyword_id=kw.id, keyword=kw.text, is_pod_relevant=kw.is_pod_relevant,
            wow=m.get("wow"), mom=m.get("mom"), yoy=m.get("yoy"), stage=row_stage,
        ))
    items.sort(key=lambda i: (getattr(i, sort) is None, -(getattr(i, sort) or 0), i.keyword))
    return PinterestPage(
        date=latest, week_end=latest - timedelta(days=int(max(lags))) if lags else None, items=items[:limit]
    )
```
Imports: `PinterestPage, PinterestTermOut` from schemas; `load_pinterest_config, pinterest_stage` from
`app.analysis.pinterest`.

- [ ] **Step 4: Run** full backend suite + `uvx ruff check app --select F` → PASS.

### Task 5: Frontend tab

**Files:**
- Modify: `frontend/lib/api.ts` (types + `listPinterest`)
- Modify: `frontend/lib/format.ts` (`SOURCE_LABEL.pinterest`, `pinterest_trends`; `formatRatio`)
- Modify: `frontend/lib/glossary.ts` (`giai_doan_pinterest`)
- Create: `frontend/components/PinterestTrends.tsx`
- Modify: `frontend/app/trends/page.tsx` (view switch)

**Interfaces:**
- Consumes: `GET /api/trends/pinterest` (Task 4).

- [ ] **Step 1: api.ts**
```ts
export type PinterestStage = "emerging" | "rising" | "peak" | "cooling" | "stable";
export type PinterestTerm = {
  keyword_id: number; keyword: string; is_pod_relevant: boolean;
  wow: number | null; mom: number | null; yoy: number | null; stage: PinterestStage | null;
};
export type PinterestPage = { date: string | null; week_end: string | null; items: PinterestTerm[] };
export type PinterestQuery = { stage?: PinterestStage; fit_only?: boolean; sort?: "mom" | "yoy"; limit?: number };
// in api:
listPinterest: (q: PinterestQuery = {}) =>
  request<PinterestPage>(`/api/trends/pinterest${toQuery({ ...q, fit_only: q.fit_only === undefined ? undefined : String(q.fit_only) })}`),
```

- [ ] **Step 2: format.ts** — `SOURCE_LABEL`: `pinterest: "Pinterest"`, `pinterest_trends: "Pinterest xu hướng"`;
```ts
/** Pinterest change ratio (0.2 = +20%); 100.01 is Pinterest's cap. */
export function formatRatio(r: number | null): string {
  if (r === null) return "—";
  if (r >= 100) return ">+10.000%";
  return formatGrowth(r);
}
```

- [ ] **Step 3: glossary.ts** — `giai_doan_pinterest: "Từ Pinterest % tăng tuần, tháng, năm: Mới nổi = tăng ≥ 1.000% so với năm trước (năm ngoái gần như chưa ai tìm); Đang tăng = tăng ≥ 20% so với tháng trước và tuần này không giảm; Đỉnh = tháng tăng nhưng tuần này giảm; Giảm = tháng này giảm; Ổn định = còn lại."`

- [ ] **Step 4: `components/PinterestTrends.tsx`** — client component:
  - state `PinterestQuery` `{ fit_only: true, sort: "mom" }`; `useApi(JSON.stringify(q), () => api.listPinterest(q))`;
    IP levels via `api.checkIp` in chunks of 50 (same helper shape as `ipLevels` in `app/trends/page.tsx`; move that
    helper to `lib/ip.ts` as `ipLevelsFor(texts: string[])` and use it from both).
  - Header line: `Pinterest Mỹ · tuần kết thúc {formatDay(week_end)} · lấy ngày {formatDay(date)}`.
  - Controls: `Select` stage (Mọi giai đoạn / Mới nổi / Đang tăng / Đỉnh / Giảm / Ổn định), `Select` sort
    (Tăng theo tháng / Tăng theo năm), `Checkbox` "Chỉ hợp làm áo" + `Hint term="chi_pod"`.
  - Table: Từ khoá (+ `IpBadge`), Tháng (`formatRatio(mom)`), Năm (`formatRatio(yoy)`), Giai đoạn
    (label map + `Hint term="giai_doan_pinterest"` in header), and a `ButtonLink` "Nghiên cứu" →
    `/tools?tool=research&tag=${encodeURIComponent(keyword)}`.
  - Empty states: no data → `EmptyState` "Chưa có dữ liệu Pinterest" / "Lần quét tới (8h hoặc 20h) sẽ lấy từ khoá
    Pinterest. Nếu vẫn trống, xem trạng thái nguồn ở Cài đặt."; filtered empty → "Không có từ khoá khớp bộ lọc".
  - Reuse `TH`/`TD` table classes from the trends page.

- [ ] **Step 5: trends page** — top `Tabs<"all" | "pinterest">` ("Mọi nguồn", "Pinterest đang tăng") synced to
  `?view=pinterest` via `useSearchParams`/`router.replace`; `view === "pinterest"` renders `<PinterestTrends />`
  instead of the existing controls + table. Update the description to mention Pinterest.

- [ ] **Step 6: Run** `npx tsc --noEmit -p . && npm run lint` → clean.

### Task 6: Verify on real data, docs, ship

- [ ] **Step 1:** Preview (`.claude/skills/preview-on-db-copy/start.sh --fresh` after copying the VPS DB into the
  preview path is not supported — instead: run the connector once against the preview copy with a scratchpad script
  `DATABASE_URL=sqlite:///$TMPDIR/pod-trend-preview/radar-copy.db .venv/bin/python <script>` that calls
  `_run_one(session_factory, PinterestTrendsConnector(), [], date.today())` then `rescore`). Check
  `localhost:3091/trends?view=pinterest` desktop + mobile, no horizontal overflow; count fit vs all terms.
- [ ] **Step 2:** `docs/HUONG-DAN.md` — Từ khoá section: tab "Pinterest đang tăng", stages, what "Chỉ hợp làm áo"
  hides; `deploy/VPS.md` unchanged.
- [ ] **Step 3:** Full backend tests + frontend checks; stop preview.
- [ ] **Step 4:** One commit (spec, plan, code, tests, docs) and push; ~5 min later check
  `backend/data/logs/deploy.log` on the VPS; after the next scan check the `pinterest_trends` scan run and
  `https://207-211-166-68.sslip.io/api/trends/pinterest`.
