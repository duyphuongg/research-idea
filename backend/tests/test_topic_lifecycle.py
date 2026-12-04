from datetime import date, timedelta

from app.analysis.topic_lifecycle import lifecycle, membership

TODAY = date(2026, 12, 4)
START = date(2026, 10, 20)


def days(*scores_from_oldest: float, start: date | None = None):
    start = start or TODAY - timedelta(days=len(scores_from_oldest) - 1)
    return [(start + timedelta(days=i), s) for i, s in enumerate(scores_from_oldest)]


def test_new_when_first_seen_in_the_last_days():
    lc = lifecycle(days(2.0, 2.4), growth=None, history_start=START)
    assert lc.stage == "new" and lc.first_seen == TODAY - timedelta(days=1) and lc.days_present == 2


def test_not_new_on_the_first_stored_day():
    lc = lifecycle([(TODAY, 3.0)], growth=None, history_start=TODAY)
    assert lc.stage == "rising"


def test_confirmed_after_most_of_a_week():
    assert lifecycle(days(2, 2.1, 2.2, 2.3, 2.4, 2.5), growth=0.3, history_start=START).stage == "confirmed"


def test_rising_with_gaps():
    pts = [(TODAY - timedelta(days=9), 2.0), (TODAY - timedelta(days=4), 2.1), (TODAY, 2.3)]
    lc = lifecycle(pts, growth=0.1, history_start=START)
    assert lc.stage == "rising" and lc.days_present == 2


def test_cooling_below_recent_peak_or_on_falling_saves():
    assert lifecycle(days(3.0, 3.5, 2.5), growth=None, history_start=START).stage == "cooling"
    assert lifecycle(days(2, 2.1, 2.2, 2.3, 2.4, 2.5), growth=-0.3, history_start=START).stage == "cooling"


def test_membership_diff_keeps_order():
    m = membership([5, 1, 9], [1, 2, 3], prev_complete=True)
    assert m.joined == (5, 9) and m.left == (2, 3)


def test_membership_unknown_without_full_previous_day():
    assert membership([1], None, prev_complete=True) is None
    assert membership([1], [1, 2], prev_complete=False) is None
