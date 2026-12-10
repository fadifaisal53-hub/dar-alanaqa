"""Text normalization shared by the rule-based router and the knowledge index.

One normalization is used for both indexing and querying, so an Arabic query
written without hamza, diacritics or the taa-marbuta still matches the source.
"""

from __future__ import annotations

import re

_TASHKEEL = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]")
_ALEF = re.compile("[أإآ]")
_TOKEN = re.compile(r"[\w\u0600-\u06FF]+", re.UNICODE)

STOPWORDS = frozenset(
    {
        # English
        "a",
        "an",
        "the",
        "and",
        "or",
        "of",
        "in",
        "on",
        "for",
        "to",
        "is",
        "are",
        "was",
        "were",
        "be",
        "what",
        "how",
        "why",
        "does",
        "do",
        "did",
        "with",
        "about",
        "from",
        "that",
        "this",
        "it",
        "as",
        "at",
        "by",
        # Arabic
        "في",
        "من",
        "على",
        "عن",
        "الى",
        "هو",
        "هي",
        "هذا",
        "هذه",
        "ذلك",
        "التي",
        "الذي",
        "ما",
        "ماذا",
        "كيف",
        "لماذا",
        "هل",
        "ثم",
        "او",
        "و",
        "مع",
        "كان",
        "كانت",
        "بين",
        "كل",
    }
)


def normalize(text: str) -> str:
    """Strip Arabic diacritics/tatweel and unify alef, yaa and taa-marbuta."""
    text = _TASHKEEL.sub("", text)
    text = _ALEF.sub("ا", text)
    text = text.replace("\u0640", "").replace("ى", "ي").replace("ة", "ه")
    return text.lower()


def tokens(text: str) -> list[str]:
    """Content tokens after normalization, keeping order and dropping stopwords."""
    return [
        token
        for token in _TOKEN.findall(normalize(text))
        if len(token) > 1 and token not in STOPWORDS
    ]


def fts_match_query(text: str) -> str | None:
    """Build an FTS5 MATCH expression; None when only stopwords remain."""
    unique = list(dict.fromkeys(tokens(text)))
    if not unique:
        return None
    return " OR ".join(f'"{token}"' for token in unique)
