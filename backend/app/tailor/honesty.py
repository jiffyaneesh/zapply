from __future__ import annotations

import re
from typing import Any

from app.profile.schema import Profile


_NUM = re.compile(r"\b\d+(?:\.\d+)?%?|\b\d{1,3}(?:,\d{3})+\b")


def _companies(profile: Profile) -> set[str]:
    return {w.company.strip().lower() for w in profile.work_experience if w.company.strip()}


def _schools(profile: Profile) -> set[str]:
    return {e.school.strip().lower() for e in profile.education if e.school.strip()}


def _source_text(profile: Profile) -> str:
    parts = [
        profile.headline,
        profile.summary,
        profile.raw_resume_text,
        " ".join(profile.skills),
    ]
    for w in profile.work_experience:
        parts.append(w.company)
        parts.append(w.title)
        parts.extend(w.bullets)
    for e in profile.education:
        parts.extend([e.school, e.degree, e.field])
    return "\n".join(parts).lower()


def honesty_check(original: Profile, tailored: Profile) -> dict[str, Any]:
    """Reject invented employers/schools and numeric claims not in source. ponytail ceiling: lexical only."""
    flags: list[str] = []
    source = _source_text(original)
    orig_cos = _companies(original)
    for c in _companies(tailored):
        if c and c not in orig_cos:
            flags.append(f"invented employer: {c}")

    orig_schools = _schools(original)
    for s in _schools(tailored):
        if s and s not in orig_schools:
            flags.append(f"invented school: {s}")

    if len(tailored.work_experience) > len(original.work_experience):
        flags.append("added work experience entries")

    for w in tailored.work_experience:
        for bullet in w.bullets:
            for num in _NUM.findall(bullet):
                token = num.lower()
                if token not in source and num not in source:
                    # allow bare years already on role dates
                    if re.fullmatch(r"20\d{2}|19\d{2}", num):
                        continue
                    flags.append(f"unverified metric: {num} in “{bullet[:80]}”")

    # Cap noise
    flags = flags[:12]
    return {
        "ok": len(flags) == 0,
        "flags": flags,
    }
