"""Collecting data from every source, plus the clean-up after a scan."""

import logging
from collections.abc import Sequence
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import Engine, delete, select
from sqlalchemy.orm import Session, sessionmaker

from app.connectors.base import Connector
from app.db import utcnow
from app.models import ProductSnapshot, RawPayload, Seed, ShopSnapshot, TrendSignal
from app.pipeline.jobs import ScanJob
from app.pipeline.rescore import rescore
from app.pipeline.runs import MAX_ERROR_LEN, finish_run, start_run
from app.pipeline.store import persist_batch

logger = logging.getLogger(__name__)
VACUUM_WEEKDAY = 6  # Sunday


async def collect(
    session_factory: sessionmaker[Session],
    connectors: list[Connector],
    jobs: Sequence[ScanJob],
    today: date,
) -> list[int]:
    """Run every connector and job, then rescore. Returns the scan run ids."""
    with session_factory() as session:
        keywords = list(
            session.scalars(select(Seed.keyword).where(Seed.active.is_(True)).order_by(Seed.id))
        )

    run_ids = [await _run_one(session_factory, c, keywords, today) for c in connectors]
    for job in jobs:
        try:  # the job records its own ScanRun
            run_ids.append(await job.run(session_factory, keywords, today))
        except Exception:
            logger.exception("Job %s failed", job.name)

    try:
        with session_factory() as session:
            rescore(session, today)
            session.commit()
    except Exception:  # scoring must never break a scan
        logger.exception("Rescoring failed")
    return run_ids


def clean_up(
    session_factory: sessionmaker[Session], today: date, *, retention_days: int, snapshot_days: int
) -> None:
    """Drop old raw payloads and snapshots; VACUUM once a week."""
    with session_factory() as session:
        purge_raw_payloads(session, older_than=utcnow() - timedelta(days=retention_days))
        prune_snapshots(session, before=today - timedelta(days=snapshot_days))
        session.commit()
        bind = session.get_bind()
    if today.weekday() == VACUUM_WEEKDAY:  # give back the week's freed pages; rewriting ~100MB per scan is wasteful
        vacuum(bind)
    checkpoint(bind)


async def _run_one(
    session_factory: sessionmaker[Session], connector: Connector, keywords: list[str], today: date
) -> int:
    run_id = start_run(session_factory, connector.name)

    status, records, error = "ok", 0, None
    try:
        raw = await connector.fetch(keywords)
        try:
            normalized = connector.normalize(raw, today)
            with session_factory() as session:
                if getattr(connector, "replace_daily_signals", False):
                    metrics = {sig.metric for sig in normalized.signals}
                    if metrics:  # same-day rerun: retract rows this batch no longer produces
                        session.execute(
                            delete(TrendSignal).where(
                                TrendSignal.source == connector.name,
                                TrendSignal.date == today,
                                TrendSignal.metric.in_(metrics),
                            )
                        )
                records = persist_batch(session, normalized, today)
                session.commit()
        except BaseException:  # also on Ctrl-C / a kill mid-persist: keep what's needed to debug it
            _keep_raw(session_factory, run_id, connector.name, raw.payloads)
            raise
        if raw.errors:
            _keep_raw(session_factory, run_id, connector.name, raw.payloads)
            status = "partial" if raw.payloads else "failed"
            error = "\n".join(raw.errors)[:MAX_ERROR_LEN]
    except Exception as exc:  # isolate one connector's failure from the rest
        logger.exception("Connector %s failed", connector.name)
        status, error = "failed", f"{type(exc).__name__}: {exc}"[:MAX_ERROR_LEN]

    finish_run(session_factory, run_id, connector.name, status, records, error)
    return run_id


def _keep_raw(
    session_factory: sessionmaker[Session], run_id: int, source: str, payloads: list[dict[str, Any]]
) -> None:
    """Store a run's raw API responses, only when something went wrong: they exist for debugging, and the
    Etsy ones are ~60 MB per scan (written, then deleted a day later, they bloated the DB and its WAL)."""
    try:
        with session_factory() as session:
            for payload in payloads:
                session.add(RawPayload(scan_run_id=run_id, source=source, payload=payload))
            session.commit()
    except Exception:  # never hide the run's real error behind this one
        logger.warning("Could not store raw payloads of run %s", run_id, exc_info=True)


def checkpoint(engine: Engine) -> None:
    """Fold the scan's writes into the DB file and empty the -wal file (it would otherwise stay at its peak size)."""
    if engine.dialect.name != "sqlite":
        return
    try:
        with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as con:
            # TRUNCATE waits for readers while holding off writers: wait 1 s at most, not the usual 15 s, so a
            # click in the web app is never stuck behind it
            con.exec_driver_sql("PRAGMA busy_timeout=1000")
            try:
                con.exec_driver_sql("PRAGMA wal_checkpoint(TRUNCATE)")
            finally:
                con.exec_driver_sql("PRAGMA busy_timeout=15000")
    except Exception:  # a busy reader only makes it partial; the next scan tries again
        logger.warning("WAL checkpoint skipped", exc_info=True)


def vacuum(engine: Engine) -> None:
    """Give the space of deleted rows back to the disk (SQLite never shrinks the file on its own)."""
    if engine.dialect.name != "sqlite":
        return
    try:
        with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as con:
            con.exec_driver_sql("VACUUM")
    except Exception:  # e.g. the app holds a read lock; the next scan tries again
        logger.warning("VACUUM skipped", exc_info=True)


def purge_raw_payloads(session: Session, older_than: datetime) -> int:
    result = session.execute(delete(RawPayload).where(RawPayload.fetched_at < older_than))
    return result.rowcount or 0


def prune_snapshots(session: Session, before: date) -> int:
    """Delete daily listing and shop snapshots older than `before`; every view reads at most ~90 days back."""
    removed = 0
    for model in (ProductSnapshot, ShopSnapshot):
        removed += session.execute(delete(model).where(model.date < before)).rowcount or 0
    return removed
