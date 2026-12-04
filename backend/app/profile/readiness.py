"""Is the profile complete enough to fill real applications?"""

from __future__ import annotations

from typing import TypedDict

from app.apply.mapping import profile_fact
from app.profile.schema import Profile

# (path understood by profile_fact, human label)
REQUIRED_FACTS = [
    ("personal.first_name", "First name"),
    ("personal.last_name", "Last name"),
    ("personal.email", "Email"),
    ("personal.phone", "Phone"),
    ("personal.city", "City"),
    ("personal.country", "Country"),
]
RECOMMENDED_FACTS = [
    ("personal.linkedin_url", "LinkedIn URL"),
    ("current_company", "Current company (or leave blank if unemployed)"),
    ("school", "School (add an education entry)"),
    ("grad_year", "Graduation year (education end date)"),
    ("referral", "Default 'how did you hear about us' answer"),
    ("personal.earliest_start", "Earliest start date"),
    ("salary", "Minimum salary"),
]


class Readiness(TypedDict):
    ready: bool
    blocking: list[str]
    recommended: list[str]


def _absent(profile: Profile, facts: list[tuple[str, str]]) -> list[str]:
    return [label for path, label in facts if not profile_fact(profile, path).strip()]


def check_readiness(profile: Profile) -> Readiness:
    blocking = _absent(profile, REQUIRED_FACTS)
    return {"ready": not blocking, "blocking": blocking, "recommended": _absent(profile, RECOMMENDED_FACTS)}
