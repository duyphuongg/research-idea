"""Results kept until the data changes.

The heavy views (Best Sellers metrics, shop metrics, the tag corpus and tag research) only change when a scan run
finishes, which happens twice a day, often in the launchd process. So the cache key is the database plus the
latest `scan_runs.finished_at`, read on every call (one cheap query), not an in-process counter.
"""

import threading
from collections import OrderedDict
from collections.abc import Callable
from typing import Any, TypeVar

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import ScanRun

T = TypeVar("T")
MAX_ENTRIES = 64  # tag research keeps one entry per tag looked up

enabled = True  # tests switch it off so data they insert mid-test is always read
_store: "OrderedDict[tuple[str, Any], tuple[Any, Any]]" = OrderedDict()
_lock = threading.Lock()  # endpoints run in a thread pool


def data_version(session: Session) -> tuple[str, Any]:
    return str(session.get_bind().url), session.scalar(select(func.max(ScanRun.finished_at)))


def per_scan(session: Session, name: str, compute: Callable[[Session], T], *, arg: Any = None) -> T:
    """`compute(s)`, reused until another scan run finishes.

    `compute` gets its own short-lived session, and every ORM object it loaded is detached before the result is
    shared: a later rollback or expire in some request's session can't touch what other threads read. Values are
    shared between threads, so treat them as read-only.
    """
    if not enabled:
        return compute(session)
    version = data_version(session)
    key = (name, arg)
    with _lock:
        hit = _store.get(key)
        if hit is not None and hit[0] == version:
            _store.move_to_end(key)
            return hit[1]
    with Session(bind=session.get_bind(), expire_on_commit=False) as own:
        value = compute(own)
        own.expunge_all()
    with _lock:
        _store[key] = (version, value)
        _store.move_to_end(key)
        while len(_store) > MAX_ENTRIES:
            _store.popitem(last=False)
    return value


def clear() -> None:
    with _lock:
        _store.clear()
