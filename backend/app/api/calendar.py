from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.analysis.us_calendar import (
    HANDOFF_PHASES,
    advice_for,
    PHASE_LABEL,
    load_calendar,
    milestones,
    next_up,
    occurrences,
    phase,
)
from app.api.deps import get_session
from app.clock import us_today
from app.api.schemas import CalendarEventOut, CalendarNextUp, CalendarOccasion, CalendarPage
from app.analysis.topics import load_topics_config
from app.services.calendar_ideas import (
    hot_combos,
    hot_tag_index,
    latest_scores,
    latest_topic_rows,
    radar_matches,
    seed_ideas,
    topic_matches,
)
from app.services.cache import per_scan
from app.services.tools import corpus

router = APIRouter(prefix="/api")

HANDOFF_LOOKAHEAD_DAYS = 180  # past the requested horizon, so an event near its end still finds the next one


@router.get("/calendar/occasions", response_model=list[CalendarOccasion])
def list_occasions(today: date | None = None) -> list[CalendarOccasion]:
    """Events to filter listings by (not sales: their theme words are just "gift"), next one first."""
    today = today or us_today()
    seen: set[str] = set()
    out = []
    for occ in occurrences(load_calendar().events, today, 366):
        if occ.end < today:  # just ended: it comes back as next year's occurrence
            continue
        if occ.event.type != "sale" and occ.event.theme_words and occ.event.key not in seen:
            seen.add(occ.event.key)
            out.append(CalendarOccasion(key=occ.event.key, name=occ.event.name, start=occ.start))
    return out


@router.get("/calendar", response_model=CalendarPage)
def get_calendar(
    days: int = Query(120, ge=1, le=400),
    today: date | None = None,
    session: Session = Depends(get_session),
) -> CalendarPage:
    today = today or us_today()
    cfg = load_calendar()
    defs, fulfillment_days, buffer = cfg.events, cfg.fulfillment_days, cfg.ship_buffer_days
    scores = latest_scores(session)
    topics = latest_topic_rows(session)
    tags = corpus(session)
    index = per_scan(session, "hot_tag_index", lambda s: hot_tag_index(corpus(s)))
    generic = load_topics_config().generic_words
    events = []
    lookup = occurrences(defs, today, days + HANDOFF_LOOKAHEAD_DAYS)

    def handoff(occ, current: str) -> CalendarNextUp | None:
        if current not in HANDOFF_PHASES:
            return None
        nxt = next_up(lookup, occ)
        if nxt is None:
            return None
        nxt_phase = phase(nxt, today, fulfillment_days, buffer)
        return CalendarNextUp(
            key=nxt.event.key, name=nxt.event.name, start=nxt.start, days_until=(nxt.start - today).days,
            phase=nxt_phase, phase_label=PHASE_LABEL[nxt_phase],
        )

    for occ in occurrences(defs, today, days):
        m = milestones(occ, fulfillment_days, buffer)
        current = phase(occ, today, fulfillment_days, buffer)
        hot_listings, combos = hot_combos(occ, tags, generic, index=index)
        events.append(
            CalendarEventOut(
                key=occ.event.key,
                name=occ.event.name,
                type=occ.event.type,
                start=occ.start,
                end=occ.end,
                days_until=(occ.start - today).days,
                phase=current,
                phase_label=PHASE_LABEL[current],
                advice=advice_for(occ, current, today, m),
                note=occ.event.note,
                design_start=m.design_start,
                launch_by=m.launch_by,
                push_from=m.push_from,
                ship_by=m.ship_by,
                order_by=m.order_by,
                theme_words=list(occ.event.theme_words),
                seed_ideas=seed_ideas(session, occ, scores, defs),
                radar_matches=radar_matches(session, occ, scores),
                topic_matches=topic_matches(occ, topics),
                next_up=handoff(occ, current),
                hot_listings=hot_listings,
                hot_combos=combos,
            )
        )
    return CalendarPage(today=today, fulfillment_days=fulfillment_days, events=events)
