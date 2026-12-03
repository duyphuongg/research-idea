"""Local IP-risk check against the terms in config/ip_terms.yaml (leagues, brands, characters, celebrities, slogans)."""

import re

from app.analysis.pod_filter import singularize

MAX_NGRAM = 5
RANK = {"green": 0, "yellow": 1, "red": 2}
NAME_SUFFIXES = {"jr", "sr", "ii", "iii", "iv", "v"}


def tokens(text: str) -> list[str]:
    """Lowercase alphanumeric words, apostrophes dropped, name suffixes removed, singularized."""
    words = re.findall(r"[a-z0-9]+", text.lower().replace("'", ""))
    return [singularize(w) for w in words if w not in NAME_SUFFIXES]


class IpIndex:
    def __init__(self, terms: dict[str, dict[str, list[str]]]) -> None:
        self._index: dict[tuple[str, ...], tuple[str, str, str]] = {}  # tokens -> (term, category, level)
        for level in ("yellow", "red"):  # red added last wins over yellow on equal tokens
            for category, words in (terms.get(level) or {}).items():
                for word in words or []:
                    self._add(str(word), category, level)

    def _add(self, text: str, category: str, level: str) -> None:
        key = tuple(tokens(text))
        if 0 < len(key) <= MAX_NGRAM:
            current = self._index.get(key)
            if current is None or RANK[level] >= RANK[current[2]]:
                self._index[key] = (_plain(text), category, level)

    def check(self, text: str) -> dict:
        words = tokens(text)
        hits: list[dict] = []
        seen: set[str] = set()
        i = 0
        while i < len(words):
            for n in range(min(MAX_NGRAM, len(words) - i), 0, -1):  # longest match first
                found = self._index.get(tuple(words[i:i + n]))
                if found:
                    term, category, level = found
                    if term not in seen:
                        seen.add(term)
                        hits.append({"term": term, "category": category, "level": level})
                    i += n
                    break
            else:
                i += 1
        level = max((h["level"] for h in hits), key=RANK.__getitem__, default="green")
        return {"level": level, "hits": hits}


def _plain(name: str) -> str:
    """Display form: lowercase words without punctuation or name suffixes ("taylor swift")."""
    return " ".join(w for w in re.findall(r"[a-z0-9]+", name.lower().replace("'", "")) if w not in NAME_SUFFIXES)
