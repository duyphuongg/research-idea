import asyncio
import logging
from collections.abc import Sequence
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings, get_settings
from app.connectors.base import Connector
from app.db import utcnow
from app.models import ScanRun
from app.notify.telegram import send_pending
from app.pipeline.jobs import ScanJob
from app.pipeline.scan import clean_up, collect
from app.services.alerts import detect_alerts
from app.services.brief import maybe_send_morning_brief
from app.services.digest import maybe_send_weekly_digest
from app.services.topics import compute_topics
from app.settings_store import get_setting

logger = logging.getLogger(__name__)

RUNNING_STALE_AFTER = timedelta(hours=1)


async def run_scan(
    session_factory: sessionmaker[Session],
    connectors: list[Connector],
    *,
    jobs: Sequence[ScanJob] = (),
    today: date | None = None,
    retention_days: int = 30,
    settings: Settings | None = None,
) -> list[int]:
    """One full scan: collect and rescore (pipeline), then topics, alerts, Telegram and clean-up."""
    today = today or datetime.now(timezone.utc).date()
    settings = settings or get_settings()
    run_ids = await collect(session_factory, connectors, jobs, today)

    try:
        with session_factory() as session:
            compute_topics(session, today)
            session.commit()
    except Exception:  # topics must never break a scan
        logger.exception("Topic clustering failed")

    try:
        with session_factory() as session:
            detect_alerts(session, today)
            session.commit()
    except Exception:  # alerts must never break a scan
        logger.exception("Alert detection failed")

    try:
        with session_factory() as session:
            try:
                await send_pending(session, settings)
                await maybe_send_weekly_digest(session, settings)
                await maybe_send_morning_brief(session, settings)
            finally:  # keep sent_at for alerts already delivered (and the digest week marker)
                session.commit()
    except Exception:  # Telegram must never break a scan
        logger.exception("Telegram delivery failed")

    clean_up(session_factory, today, retention_days=retention_days, snapshot_days=settings.snapshot_retention_days)
    return run_ids


def scan_in_progress(session: Session) -> bool:
    cutoff = utcnow() - RUNNING_STALE_AFTER
    running = session.scalar(
        select(func.count())
        .select_from(ScanRun)
        .where(ScanRun.status == "running", ScanRun.started_at >= cutoff)
    )
    return bool(running)


def resolve_connectors(app: Any, session: Session, only: list[str] | None = None) -> list[Connector]:
    overrides = get_setting(session, "connectors_enabled")
    return app.state.connector_factory(app.state.settings, overrides, only)


def resolve_jobs(app: Any, session: Session, only: list[str] | None = None) -> list[ScanJob]:
    overrides = get_setting(session, "connectors_enabled")
    return app.state.job_factory(app.state.settings, overrides, only)


def try_begin_scan(app: Any) -> bool:
    return app.state.scan_lock.acquire(blocking=False)


async def execute_scan(
    app: Any, connectors: list[Connector], jobs: Sequence[ScanJob] = ()
) -> list[int]:
    """Run a scan; the caller must already hold the lock from try_begin_scan."""
    try:
        return await run_scan(
            app.state.session_factory,
            connectors,
            jobs=jobs,
            retention_days=app.state.settings.raw_retention_days,
            settings=app.state.settings,
        )
    finally:
        app.state.scan_lock.release()


def execute_scan_in_thread(app: Any, connectors: list[Connector], jobs: Sequence[ScanJob] = ()) -> list[int]:
    """execute_scan on its own event loop, for a worker thread.

    A scan does minutes of synchronous SQLite work; on the server's loop that would stall every request.
    """
    return asyncio.run(execute_scan(app, connectors, jobs))


def mark_interrupted_scans(session: Session) -> int:
    """Fail scans left 'running' by a stopped process; the caller commits."""
    runs = list(session.scalars(select(ScanRun).where(ScanRun.status == "running")))
    for run in runs:
        run.status = "failed"
        run.error = "interrupted (process restart)"
        run.finished_at = utcnow()
    return len(runs)
