import re
from collections import Counter
from itertools import groupby

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.analysis.pod_filter import singularize
from app.analysis.us_calendar import EventDef, Occurrence, load_calendar
from app.analysis.tag_tools import Corpus
from app.analysis.topics import MIN_KEY_CHARS
from app.api.schemas import CalendarCombo, CalendarIdea, CalendarMatch, CalendarTopic
from app.keywords import canonical_keyword, normalize_keyword
from app.models import Keyword, KeywordScore, Seed, TopicSnapshot


def _tokens(text: str) -> set[str]:
    return {singularize(t) for t in re.findall(r"[a-z0-9]+", text.lower())}


def latest_scores(session: Session) -> dict[int, float]:
    latest = session.scalar(select(func.max(KeywordScore.date)))
    if latest is None:
        return {}
    rows = session.execute(
        select(KeywordScore.keyword_id, KeywordScore.score).where(KeywordScore.date == latest)
    )
    return {keyword_id: score for keyword_id, score in rows}


def seed_ideas(
    session: Session,
    occ: Occurrence,
    scores: dict[int, float],
    all_events: list[EventDef] | None = None,
) -> list[CalendarIdea]:
    event = occ.event
    if not event.theme_words or not event.cross_seeds:
        return []
    lead = event.theme_words[0]
    if all_events is None:
        all_events = load_calendar().events
    # Seeds sharing a word with any event's lead or this template's literal words
    # would produce nonsense ("halloween halloween nurse", "nurse gift gift").
    # Events with cross_seeds off never prefix seeds, so their leads don't count.
    blocked = _tokens(event.idea_template.replace("{lead}", " ").replace("{seed}", " "))
    for e in all_events:
        if e.theme_words and e.cross_seeds:
            blocked |= _tokens(e.theme_words[0])
    active = list(session.scalars(select(Seed).where(Seed.active.is_(True)).order_by(Seed.id)))
    seed_texts = {normalize_keyword(s.keyword) for s in active}
    ideas = []
    seen: set[str] = set()
    for seed in active:
        if _tokens(seed.keyword) & blocked:
            continue
        raw = event.idea_template.format(lead=lead, seed=seed.keyword)
        text = normalize_keyword(" ".join(t for t, _ in groupby(raw.split())))
        if text in seen:
            continue
        seen.add(text)
        keyword = session.scalar(select(Keyword).where(Keyword.text == text)) or session.scalar(
            select(Keyword).where(Keyword.text == canonical_keyword(text))
        )
        ideas.append(
            CalendarIdea(
                keyword=text,
                keyword_id=keyword.id if keyword else None,
                score=scores.get(keyword.id) if keyword else None,
                is_seed=text in seed_texts,
            )
        )
    return ideas


def radar_matches(
    session: Session, occ: Occurrence, scores: dict[int, float], limit: int = 8
) -> list[CalendarMatch]:
    themes = [_tokens(w) for w in occ.event.theme_words if w]
    if not themes or not scores:
        return []
    keywords = session.scalars(
        select(Keyword).where(Keyword.id.in_(scores.keys()), Keyword.is_pod_relevant.is_(True))
    )
    matches = [
        CalendarMatch(keyword_id=k.id, keyword=k.text, score=scores[k.id])
        for k in keywords
        if any(theme <= _tokens(k.text) for theme in themes)
    ]
    matches.sort(key=lambda m: (-m.score, m.keyword))
    return matches[:limit]


def latest_topic_rows(session: Session) -> list[TopicSnapshot]:
    latest = session.scalar(select(func.max(TopicSnapshot.date)))
    if latest is None:
        return []
    return list(session.scalars(
        select(TopicSnapshot).where(TopicSnapshot.date == latest, TopicSnapshot.ip_level != "red")
        .order_by(TopicSnapshot.rank)
    ))


def topic_matches(occ: Occurrence, topics: list[TopicSnapshot], limit: int = 6) -> list[CalendarTopic]:
    """Latest Ngách mới nổi (best rank first) whose key or an alias contains one of the event's theme words."""
    themes = [_tokens(w) for w in occ.event.theme_words if w]
    out = []
    for t in topics:
        names = [t.key, *(t.aliases or [])]
        if any(theme <= _tokens(name) for theme in themes for name in names):
            out.append(CalendarTopic(key=t.key, score=t.score, listings=t.listings, rank=t.rank))
            if len(out) >= limit:
                break
    return out


COMBOS = 6
MIN_COMBO_LISTINGS = 2
EVENT_WORD_SHARE = 0.7  # a tag this concentrated on the event's listings is another word for the event ("holiday")


HotTag = tuple[tuple[str, ...], frozenset[str]]  # (canonical words, singular tokens) of one tag


def hot_tag_index(corpus: Corpus) -> list[list[HotTag]]:
    """Tags of each selling listing, split once: hot_combos runs for every calendar event over the same tags."""
    split: dict[str, HotTag] = {}
    out = []
    for row in corpus.listings:
        if row.hot:
            for tag in row.tags:
                if tag not in split:
                    split[tag] = (tuple(canonical_keyword(tag).split()), frozenset(_tokens(tag)))
            out.append([split[tag] for tag in row.tags])
    return out


def hot_combos(
    occ: Occurrence,
    corpus: Corpus,
    generic: frozenset[str],
    limit: int = COMBOS,
    *,
    index: list[list[HotTag]] | None = None,
) -> tuple[int, list[CalendarCombo]]:
    """Selling listings tagged with the event (a tag holding a theme word) and the ideas they pair it with.

    "christmas cat sweatshirt" counts for Christmas as "cat": theme and generic words are dropped from each tag. Tags
    that mostly appear on the event's listings ("holiday", "merry" for Christmas) are the event again, not a pairing.
    Pass `index` (hot_tag_index of the corpus) when calling for many events.
    """
    if occ.event.type == "sale":  # theme words are just "gift": every listing would match
        return 0, []
    themes = [_tokens(w) for w in occ.event.theme_words if w]
    drop = generic | frozenset().union(*themes)
    event_counts: Counter[str] = Counter()
    all_counts: Counter[str] = Counter()
    matched = 0
    for tags in index if index is not None else hot_tag_index(corpus):
        keys = set()
        for words, _ in tags:  # same as topic_key(tag, drop)
            key = " ".join(w for w in words if w not in drop)
            if len(key) >= MIN_KEY_CHARS:
                keys.add(key)
        all_counts.update(keys)
        if any(theme <= toks for _, toks in tags for theme in themes):
            matched += 1
            event_counts.update(keys)
    ranked = sorted(event_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return matched, [
        CalendarCombo(tag=k, listings=n)
        for k, n in ranked
        if n >= MIN_COMBO_LISTINGS and n / all_counts[k] <= EVENT_WORD_SHARE
    ][:limit]
