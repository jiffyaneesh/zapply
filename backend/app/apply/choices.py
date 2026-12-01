"""Pure helpers for matching a desired answer against the options a form offers."""

from __future__ import annotations

import re

_PUNCT = re.compile(r"[^\w\s]", re.UNICODE)
_SPACES = re.compile(r"\s+")
YES_NO = {"yes", "no"}
OTHER_SCHOOL_HINT = re.compile(r"school\s+not\s+listed|other\b", re.I)


def normalize(text: str) -> str:
    return _SPACES.sub(" ", _PUNCT.sub(" ", text.lower())).strip()


def split_values(value: str) -> list[str]:
    """Multi-select answers are stored as 'a; b' or 'a, b'."""
    parts = re.split(r"[;\n]|,(?=\s)", value)
    return [p.strip() for p in parts if p.strip()]


def _unique(indexes: list[int]) -> int | None:
    return indexes[0] if len(indexes) == 1 else None


def pick_option(options: list[str], value: str) -> int | None:
    """Index of the option that best matches value, or None when absent or ambiguous.

    Ambiguity returns None on purpose: a wrong dropdown pick is worse than a blocker.
    """
    want = normalize(value)
    if not want:
        return None
    normalized = [normalize(o) for o in options]

    exact = [i for i, o in enumerate(normalized) if o == want]
    if exact:
        return exact[0]

    if want in YES_NO:
        first_word = [i for i, o in enumerate(normalized) if o.split(" ")[:1] == [want]]
        return _unique(first_word)

    if len(want) >= 3:
        contained = [i for i, o in enumerate(normalized) if f" {want} " in f" {o} "]
        if contained:
            return _unique(contained)
        containing = [i for i, o in enumerate(normalized) if len(o) >= 3 and f" {o} " in f" {want} "]
        if containing:
            return _unique(containing)

    return None


def pick_school_option(options: list[str], school: str, *, question: str) -> int | None:
    """School lists are huge; when the school is absent and the form offers an
    'Other (School Not Listed)' escape hatch, use it."""
    match = pick_option(options, school) if school else None
    if match is not None:
        return match
    if not OTHER_SCHOOL_HINT.search(question):
        return None
    others = [i for i, o in enumerate(options) if normalize(o).startswith("other")]
    return _unique(others)


def pick_many(options: list[str], value: str) -> list[int]:
    picked: list[int] = []
    for part in split_values(value):
        index = pick_option(options, part)
        if index is not None and index not in picked:
            picked.append(index)
    return picked
