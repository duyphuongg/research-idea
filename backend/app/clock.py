"""The app's three clocks, in one place.

- UTC: every stored timestamp is naive UTC, and scans key their snapshots by the UTC date (the "data date").
- US Eastern: the selling calendar (holidays, shipping cut-offs) runs on the US buyer's date.
- Local (the Mac's zone): only Telegram quiet hours and the dates printed in the brief/digest use it.
"""

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

US_TZ = ZoneInfo("America/New_York")


def utcnow() -> datetime:
    """Naive UTC timestamp; all datetimes in the DB are naive UTC."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def utc_today() -> date:
    """The data date: the UTC date scans store their snapshots under."""
    return datetime.now(timezone.utc).date()


def us_today() -> date:
    """Today for a US buyer (Eastern time), used by the selling calendar."""
    return datetime.now(US_TZ).date()
