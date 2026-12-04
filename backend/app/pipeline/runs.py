"""ScanRun bookkeeping shared by every scan source."""

import logging

from sqlalchemy.orm import Session, sessionmaker

from app.db import utcnow
from app.models import ScanRun

logger = logging.getLogger(__name__)
MAX_ERROR_LEN = 5000


def start_run(session_factory: sessionmaker[Session], source: str) -> int:
    with session_factory() as session:
        run = ScanRun(source=source, status="running")
        session.add(run)
        session.commit()
        return run.id


def finish_run(
    session_factory: sessionmaker[Session],
    run_id: int,
    source: str,
    status: str,
    records: int,
    error: str | None,
) -> None:
    try:
        with session_factory() as session:
            run = session.get(ScanRun, run_id)
            run.status = status
            run.records = records
            run.error = error
            run.finished_at = utcnow()
            session.commit()
    except Exception:
        logger.exception("Could not finalize scan run %s for %s", run_id, source)
