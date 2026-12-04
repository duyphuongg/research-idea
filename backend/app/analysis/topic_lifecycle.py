"""Topic detail logic (pure): where a niche is in its life, and which listings joined or left it."""

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

Stage = Literal["new", "rising", "confirmed", "cooling"]

NEW_DAYS = 3  # first seen this recently → "new"
CONFIRM_WINDOW = 7
CONFIRM_DAYS = 5  # present on this many of the last CONFIRM_WINDOW days → "confirmed"
COOL_RATIO = 0.8  # score below this share of its recent peak → "cooling"
COOL_GROWTH = -0.2  # or saves 20% below the week before


@dataclass(frozen=True)
class Lifecycle:
    stage: Stage
    first_seen: date
    days_present: int  # distinct days in the last CONFIRM_WINDOW days
    peak_score: float  # highest score in the last CONFIRM_WINDOW days


def lifecycle(
    points: list[tuple[date, float]],
    growth: float | None,
    history_start: date,
) -> Lifecycle:
    """Stage from the topic's (date, score) history, oldest first; the last point is today.

    `history_start` is the first date any topic was stored: a topic seen on that day may be older, so it is
    never called "new".
    """
    today, score = points[-1]
    first_seen = points[0][0]
    recent = [(d, s) for d, s in points if d > today - timedelta(days=CONFIRM_WINDOW)]
    days_present = len({d for d, _ in recent})
    peak = max(s for _, s in recent)
    if score < COOL_RATIO * peak or (growth is not None and growth <= COOL_GROWTH):
        stage: Stage = "cooling"
    elif first_seen > history_start and (today - first_seen).days < NEW_DAYS:
        stage = "new"
    elif days_present >= CONFIRM_DAYS:
        stage = "confirmed"
    else:
        stage = "rising"
    return Lifecycle(stage, first_seen, days_present, peak)


@dataclass(frozen=True)
class Membership:
    joined: tuple[int, ...]  # in today's order
    left: tuple[int, ...]  # in the previous day's order


def membership(today_ids: list[int], prev_ids: list[int] | None, prev_complete: bool) -> Membership | None:
    """Listings that joined / left since the previous stored day.

    None when there is no previous day or it only stored a sample of its listings (rows before full membership
    was saved), since a diff against a sample would call most listings "new".
    """
    if prev_ids is None or not prev_complete:
        return None
    before = set(prev_ids)
    now = set(today_ids)
    return Membership(
        joined=tuple(i for i in today_ids if i not in before),
        left=tuple(i for i in prev_ids if i not in now),
    )
