"""Etsy tag tools (pure): score a seller's 13 tags and research one tag against tracked listings."""

from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal

from app.keywords import canonical_keyword, normalize_keyword

ETSY_TAGS = 13
ETSY_TAG_CHARS = 20
SUGGESTIONS = 10
COOCCUR = 20

Verdict = Literal["good", "weak", "replace"]


@dataclass(frozen=True)
class Listing:
    product_id: int
    tags: frozenset[str]  # canonical
    hot: bool  # breaking out / steady / graduated now


@dataclass
class Corpus:
    """Tag counts over tracked apparel listings, built once per scan date."""

    listings: list[Listing]
    count: Counter = field(default_factory=Counter)  # canonical tag → listings using it
    hot_count: Counter = field(default_factory=Counter)
    hot_total: int = 0

    @classmethod
    def build(cls, listings: list[Listing]) -> "Corpus":
        c = cls(listings)
        for row in listings:
            c.count.update(row.tags)
            if row.hot:
                c.hot_count.update(row.tags)
                c.hot_total += 1
        return c

    def lift(self, tag: str) -> float:
        """How much more often hot listings use the tag than listings overall (1 = same; smoothed)."""
        n = len(self.listings)
        return ((self.hot_count[tag] + 1) / (self.hot_total + 2)) / ((self.count[tag] + 1) / (n + 2))


@dataclass(frozen=True)
class TagScore:
    tag: str
    listings: int
    hot_listings: int
    lift: float
    too_long: bool
    duplicate_of: str | None
    ip_level: str
    verdict: Verdict
    reason: str


def _verdict(listings: int, hot: int, lift: float, too_long: bool, duplicate_of: str | None, ip: str) -> tuple[Verdict, str]:
    if ip == "red":
        return "replace", "Có tên thương hiệu / nhân vật — dễ bị gỡ listing"
    if too_long:
        return "replace", f"Dài hơn {ETSY_TAG_CHARS} ký tự — Etsy không nhận"
    if duplicate_of:
        return "replace", f"Trùng với “{duplicate_of}” (Etsy coi số ít, số nhiều là một) — phí 1 ô tag"
    if listings == 0:
        return "weak", "Chưa thấy mẫu nào dùng — ít người tìm, hoặc quá hẹp"
    if hot == 0:
        return "weak", f"{listings} mẫu dùng nhưng chưa mẫu đang lên nào dùng"
    if lift >= 1.2:
        return "good", f"Mẫu đang lên dùng nhiều hơn bình thường ({lift:.1f}×)"
    return "good", f"{hot} mẫu đang lên dùng"


def score_tags(raw: list[str], corpus: Corpus, ip_level: Callable[[str], str]) -> tuple[list[TagScore], int, list[dict]]:
    """Per-tag verdicts, a 0–100 score for the set, and replacement suggestions.

    Score: each of the 13 slots counts; a good tag scores 1, a weak one 0.4, an empty or replace slot 0.
    Suggestions: tags most used by hot listings that share at least one tag with the set, not already in it.
    """
    scores: list[TagScore] = []
    seen: dict[str, str] = {}
    for text in raw[:ETSY_TAGS]:
        tag = normalize_keyword(text)
        if not tag:
            continue
        key = canonical_keyword(tag)
        listings, hot = corpus.count[key], corpus.hot_count[key]
        lift = corpus.lift(key)
        too_long = len(tag) > ETSY_TAG_CHARS
        dup = seen.get(key)
        seen.setdefault(key, tag)
        ip = ip_level(tag)
        verdict, reason = _verdict(listings, hot, lift, too_long, dup, ip)
        scores.append(TagScore(tag, listings, hot, round(lift, 2), too_long, dup, ip, verdict, reason))

    points = sum({"good": 1.0, "weak": 0.4, "replace": 0.0}[s.verdict] for s in scores)
    total = round(100 * points / ETSY_TAGS)

    mine = set(seen)
    near = Counter()
    for row in corpus.listings:
        if row.hot and row.tags & mine:
            near.update(row.tags - mine)
    suggestions = [
        {"tag": t, "hot_listings": n, "listings": corpus.count[t]}
        for t, n in near.most_common()
        if len(t) <= ETSY_TAG_CHARS
    ]
    suggestions = [s for s in suggestions[: SUGGESTIONS * 3] if ip_level(s["tag"]) != "red"][:SUGGESTIONS]
    return scores, total, suggestions


def _lift(corpus: Corpus, rows: list[Listing]) -> float | None:
    if not rows:
        return None
    n, hot = len(corpus.listings), sum(1 for r in rows if r.hot)
    return round(((hot + 1) / (corpus.hot_total + 2)) / ((len(rows) + 1) / (n + 2)), 2)


def research_tag(raw: str, corpus: Corpus) -> dict:
    """One phrase: listings whose tags contain it, which other tags go with it, and the hot listing ids."""
    key = canonical_keyword(normalize_keyword(raw))
    padded = f" {key} "

    def has(tag: str) -> bool:  # the phrase as whole words: "dog mom" matches "dog mom shirt"
        return tag == key or padded in f" {tag} "

    with_tag = [row for row in corpus.listings if any(has(t) for t in row.tags)]
    together = Counter()
    hot_together = Counter()
    for row in with_tag:
        others = {t for t in row.tags if not has(t)}
        together.update(others)
        if row.hot:
            hot_together.update(others)
    return {
        "tag": key,
        "listings": len(with_tag),
        "hot_listings": sum(1 for r in with_tag if r.hot),
        "lift": _lift(corpus, with_tag),
        "together": [
            {"tag": t, "listings": n, "hot_listings": hot_together[t]} for t, n in together.most_common(COOCCUR)
        ],
        "hot_ids": [r.product_id for r in with_tag if r.hot],
    }
