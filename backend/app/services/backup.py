"""Daily gzipped copy of the SQLite database (one file per day, newest N kept)."""

import gzip
import re
import shutil
import sqlite3
from datetime import date
from pathlib import Path

PREFIX = "radar-"
SUFFIX = ".db.gz"
_DAY = re.compile(rf"^{PREFIX}(\d{{4}}-\d{{2}}-\d{{2}})\.db(\.gz)?$")  # older backups are plain .db


def sqlite_path(database_url: str, base_dir: Path) -> Path | None:
    """File path of a sqlite:/// URL (relative paths resolve against base_dir); None otherwise."""
    prefix = "sqlite:///"
    if not database_url.startswith(prefix) or database_url == prefix:
        return None
    path = Path(database_url[len(prefix):])
    return path if path.is_absolute() else (base_dir / path).resolve()


def _drop_raw_payloads(con: sqlite3.Connection) -> None:
    """Raw API responses are most of the file and only useful for debugging the live DB."""
    if con.execute("select 1 from sqlite_master where type='table' and name='raw_payloads'").fetchone():
        con.execute("delete from raw_payloads")
        con.commit()
        con.execute("vacuum")


def backup_database(db_path: Path, dest_dir: Path, *, keep: int = 14, today: date | None = None) -> Path:
    """Consistent online copy via SQLite's backup API, without raw payloads, gzipped (~3x smaller);
    a second run on the same day replaces it. Restore: `gunzip -c radar-YYYY-MM-DD.db.gz > radar.db`."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    day = f"{(today or date.today()):%Y-%m-%d}"
    target = dest_dir / f"{PREFIX}{day}{SUFFIX}"
    plain = dest_dir / f"{PREFIX}{day}.db.tmp"
    packed = target.with_name(target.name + ".tmp")
    try:
        src = sqlite3.connect(db_path)
        try:
            dst = sqlite3.connect(plain)
            try:
                src.backup(dst)
                _drop_raw_payloads(dst)
            finally:
                dst.close()
        finally:
            src.close()
        with plain.open("rb") as fin, gzip.open(packed, "wb", compresslevel=6) as fout:
            shutil.copyfileobj(fin, fout, length=1024 * 1024)
        packed.replace(target)
    finally:
        plain.unlink(missing_ok=True)
        packed.unlink(missing_ok=True)
    (dest_dir / f"{PREFIX}{day}.db").unlink(missing_ok=True)  # same day's uncompressed copy from before
    by_day: dict[str, list[Path]] = {}
    for path in dest_dir.iterdir():
        if m := _DAY.match(path.name):
            by_day.setdefault(m.group(1), []).append(path)
    for old_day in sorted(by_day)[:-keep]:
        for path in by_day[old_day]:
            path.unlink()
    return target
