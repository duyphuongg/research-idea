"""Pinterest growth for our own keywords (Watchlist + best-scored apparel keywords).

Pinterest's own rising lists are mostly outfits, food and images; looking up the keywords we already rank tells
whether an apparel idea is also rising on Pinterest. 20 terms per request; Pinterest only knows terms people search
often enough (~1 in 6 of ours), the rest are recorded as misses and retried a week later.
"""

import asyncio
import logging
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.analysis.pinterest import PinterestConfig, load_pinterest_config
from app.connectors.base import ConnectorError
from app.connectors.http import RateLimiter, Sleep
from app.connectors.pinterest_trends import get_json, pinterest_client
from app.keywords import normalize_keyword
from app.models import Keyword, KeywordScore, Seed, TrendSignal
from app.pipeline.runs import MAX_ERROR_LEN, finish_run, start_run

logger = logging.getLogger(__name__)
SOURCE = "pinterest_lookup"  # scan run name; signals are stored under "pinterest"
SIGNAL_SOURCE = "pinterest"
TERMS_PER_CALL = 20
REFRESH_DAYS = 3  # Pinterest data is weekly
MISS_DAYS = 7  # a term Pinterest doesn't know is asked again after this
MAX_CONSECUTIVE_FAILURES = 3
GROWTH = (("wow", "wow_change"), ("mom", "mom_change"), ("yoy", "yoy_change"))


def pick_keywords(session: Session, today: date, limit: int) -> list[tuple[int, str]]:
    """Active Watchlist keywords, then the best-scored apparel keywords, minus recent lookups and misses."""
    recent = select(TrendSignal.keyword_id).where(
        TrendSignal.source == SIGNAL_SOURCE,
        ((TrendSignal.metric != "lookup_miss") & (TrendSignal.date > today - timedelta(days=REFRESH_DAYS)))
        | ((TrendSignal.metric == "lookup_miss") & (TrendSignal.date > today - timedelta(days=MISS_DAYS))),
    )
    seeds = list(session.execute(
        select(Keyword.id, Keyword.text)
        .join(Seed, Seed.keyword == Keyword.text)
        .where(Seed.active.is_(True), Keyword.id.not_in(recent))
        .order_by(Seed.id)
    ).all())
    picked = {kid for kid, _ in seeds}
    latest = session.scalar(select(func.max(KeywordScore.date)))
    scored = [] if latest is None else session.execute(
        select(Keyword.id, Keyword.text)
        .join(KeywordScore, KeywordScore.keyword_id == Keyword.id)
        .where(KeywordScore.date == latest, Keyword.is_pod_relevant.is_(True), Keyword.id.not_in(recent))
        .order_by(KeywordScore.score.desc(), Keyword.id)
        .limit(limit)
    ).all()
    return (seeds + [(kid, text) for kid, text in scored if kid not in picked])[:limit]


def _store(session: Session, keyword_id: int, metric: str, value: float, today: date) -> None:
    row = session.scalar(select(TrendSignal).where(
        TrendSignal.keyword_id == keyword_id, TrendSignal.source == SIGNAL_SOURCE,
        TrendSignal.metric == metric, TrendSignal.date == today,
    ))
    if row is None:
        session.add(TrendSignal(keyword_id=keyword_id, source=SIGNAL_SOURCE, metric=metric, value=value, date=today))
    else:
        row.value = value


def parse_metrics(items: list[dict], lag: float) -> dict[str, dict[str, float]]:
    """Pinterest /metrics response → {normalized term: {metric: value}} for terms it knows."""
    out: dict[str, dict[str, float]] = {}
    for item in items or []:
        term = normalize_keyword(str(item.get("term") or ""))
        growth = item.get("growth_rates") or {}
        values = {m: float(growth[key]) for m, key in GROWTH if isinstance(growth.get(key), int | float)}
        if term and values:
            out[term] = {**values, "lag_days": lag}
    return out


async def run_pinterest_lookup(
    session_factory: sessionmaker[Session],
    today: date,
    *,
    config: PinterestConfig | None = None,
    sleep: Sleep = asyncio.sleep,
) -> int:
    cfg = config or load_pinterest_config()
    run_id = start_run(session_factory, SOURCE)
    with session_factory() as session:
        keywords = pick_keywords(session, today, cfg.lookup_limit)
    limiter = RateLimiter(1.0, sleep=sleep)
    found, errors, failures_in_a_row = 0, [], 0
    status = "ok"
    try:
        async with pinterest_client() as client:
            if keywords:
                data_date = date.fromisoformat(str((await get_json(
                    client, "/latest_available_date/", {}, limiter=limiter, sleep=sleep))["date"]))
                lag = float((today - data_date).days)
            for i in range(0, len(keywords), TERMS_PER_CALL):
                chunk = keywords[i:i + TERMS_PER_CALL]
                params = {
                    "terms": ",".join(text for _, text in chunk), "country": "US",
                    "end_date": data_date.isoformat(), "days": 90, "aggregation": 2,
                    "normalize_against_group": "false", "predicted_days": 0,
                }
                try:
                    items = await get_json(client, "/metrics/", params, limiter=limiter, sleep=sleep)
                    if not isinstance(items, list):
                        raise ConnectorError(f"unexpected /metrics/ payload: {type(items).__name__}")
                except ConnectorError as exc:
                    errors.append(f"terms {i + 1}-{i + len(chunk)}: {exc}")
                    failures_in_a_row += 1
                    if failures_in_a_row >= MAX_CONSECUTIVE_FAILURES:
                        raise
                    continue
                failures_in_a_row = 0
                by_term = parse_metrics(items, lag)
                with session_factory() as session:
                    for keyword_id, text in chunk:
                        metrics = by_term.get(normalize_keyword(text))
                        if metrics is None:
                            _store(session, keyword_id, "lookup_miss", 1.0, today)
                            continue
                        for metric, value in metrics.items():
                            _store(session, keyword_id, metric, value, today)
                        found += 1
                    session.commit()
    except Exception as exc:  # stop early; keep what was stored
        logger.warning("Pinterest lookup stopped: %s", type(exc).__name__)
        status = "partial" if found else "failed"
        errors.append(f"{type(exc).__name__}: {exc}")
    else:
        if errors:
            status = "partial" if found else "failed"
    finish_run(session_factory, run_id, SOURCE, status, found,
               "\n".join(errors)[:MAX_ERROR_LEN] if errors else None)
    return run_id
