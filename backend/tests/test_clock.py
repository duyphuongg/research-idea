from datetime import datetime, timezone

from app import clock


def test_clocks_agree_with_their_zones():
    now = datetime.now(timezone.utc)
    assert abs((clock.utcnow() - now.replace(tzinfo=None)).total_seconds()) < 5
    assert clock.utcnow().tzinfo is None
    assert clock.utc_today() in {now.date(), datetime.now(timezone.utc).date()}
    assert clock.us_today() in {now.astimezone(clock.US_TZ).date(), datetime.now(clock.US_TZ).date()}
