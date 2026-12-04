from __future__ import annotations

import re
from typing import Any

from app.profile.schema import Profile

SKIP = "__SKIP__"
RESUME = "__RESUME_PDF__"

# Order matters: authorization/sponsorship must win over the generic "country" rule.
RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"authori[sz]ed\s+to\s+work|work\s*authori[sz]ation|legally\s+authori[sz]ed|eligible\s+to\s+work", re.I), "work_auth"),
    (re.compile(r"sponsor|visa\s+status|require.*visa", re.I), "sponsorship"),
    # EEO / demographic questions: never auto-answer, surface as blocker if required.
    (re.compile(r"hispanic|latino|ethnic|race\b|gender|pronoun|veteran|disabilit|sexual\s+orientation|self[- ]identif", re.I), SKIP),
    (re.compile(r"graduat|grad\s*year", re.I), "grad_year"),
    (re.compile(r"(which|what).*(university|college|school)|^\W*(university|college|school)\b|school\s*name", re.I), "school"),
    (re.compile(r"^\W*degree\b|highest.*(degree|education)|level\s*of\s*education", re.I), "degree"),
    (re.compile(r"hear(?:d)?\s+(?:about|of)|how\s*did\s*you\s*(find|hear)|referral\s*source", re.I), "referral"),
    (re.compile(r"current\s*(company|employer|organi[sz]ation)", re.I), "current_company"),
    (re.compile(r"current\s*(job\s*)?(title|role|position)", re.I), "current_title"),
    (re.compile(r"when\s+can\s+you\s+start|earliest\s+start|available\s+to\s+start|start\s+date", re.I), "earliest_start"),
    (re.compile(r"portfolio\s*password|password\s*protected", re.I), "portfolio_password"),
    (re.compile(r"local\s+office|hybrid|days\s+per\s+week.*office|office\s+three\s+days", re.I), "hybrid_office"),
    (re.compile(r"salary|compensation\s*expect|expected\s*pay|desired\s*pay", re.I), "salary"),
    (re.compile(r"first\s*name|fname|given\s*name", re.I), "personal.first_name"),
    (re.compile(r"last\s*name|lname|surname|family\s*name", re.I), "personal.last_name"),
    (re.compile(r"full\s*name|legal\s*name|^name$", re.I), "full_name"),
    (re.compile(r"e-?mail", re.I), "personal.email"),
    (re.compile(r"phone|mobile|tel\b", re.I), "personal.phone"),
    (re.compile(r"\bcity\b|location \(city\)|\btown\b", re.I), "personal.city"),
    (re.compile(r"current\s*location|where\s+are\s+you\s+(currently\s+)?(located|based)|^\W*location\b", re.I), "location"),
    (re.compile(r"^\W*(state|province|region)\b|\bstate\s*/\s*province\b|\b(state|province)\W*$", re.I), "personal.state"),
    (re.compile(r"\bcountry\b", re.I), "personal.country"),
    (re.compile(r"zip|postal|post\s*code", re.I), "personal.zip_code"),
    (re.compile(r"street|address\s*line\s*1|^address$", re.I), "personal.address"),
    (re.compile(r"linkedin", re.I), "personal.linkedin_url"),
    (re.compile(r"github", re.I), "personal.github_url"),
    (re.compile(r"(website|portfolio|personal\s*site)(?!.*password)", re.I), "personal.website"),
    (re.compile(r"cover\s*letter|letter\s*of\s*interest", re.I), "cover_letter"),
    (re.compile(r"resume|\bcv\b|curriculum", re.I), "resume_file"),
]

# Paths whose answer is meaningful even when the label is phrased as a question.
QUESTION_OK = {
    "work_auth",
    "sponsorship",
    "location",
    "school",
    "grad_year",
    "referral",
    "salary",
    "degree",
    "earliest_start",
    "portfolio_password",
    "hybrid_office",
}
# Profile facts allowed into each control kind. Plain text takes anything; choices are narrower
# so a city never lands in a yes/no group.
RADIO_OK = {"work_auth", "sponsorship", "hybrid_office"}
SELECT_OK = RADIO_OK | {"school", "grad_year", "referral", "degree", "personal.country", "personal.state"}

QUESTION_START = re.compile(r"^\s*(are|do|does|did|will|would|have|has|can|is|were|was)\b", re.I)
YEAR = re.compile(r"\b(?:19|20)\d{2}\b")
STILL_EMPLOYED = re.compile(r"present|current|now|ongoing", re.I)


def _is_question(label: str) -> bool:
    return label.strip().rstrip("*✱ ").endswith("?") or bool(QUESTION_START.match(label))


def _grad_year(profile: Profile) -> str:
    for edu in profile.education:
        years = YEAR.findall(edu.end_date)
        if years:
            return years[-1]
    return ""


def _current_job(profile: Profile) -> tuple[str, str]:
    """(company, title) of the latest role, only when that role is still held."""
    if profile.personal.current_company:
        return profile.personal.current_company, profile.personal.current_title
    if not profile.work_experience:
        return "", ""
    latest = profile.work_experience[0]
    if latest.end_date and not STILL_EMPLOYED.search(latest.end_date):
        return "", ""
    return latest.company, profile.personal.current_title or latest.title


def profile_fact(profile: Profile, path: str) -> str:
    personal = profile.personal
    if path == "full_name":
        return f"{personal.first_name} {personal.last_name}".strip()
    if path == "work_auth":
        return "Yes" if profile.preferences.work_authorized_us else "No"
    if path == "sponsorship":
        return "Yes" if profile.preferences.needs_sponsorship else "No"
    if path == "grad_year":
        return _grad_year(profile)
    if path == "school":
        return profile.education[0].school if profile.education else ""
    if path == "degree":
        return profile.education[0].degree if profile.education else ""
    if path == "referral":
        return personal.referral_source
    if path == "current_company":
        return _current_job(profile)[0]
    if path == "current_title":
        return _current_job(profile)[1]
    if path == "earliest_start":
        return personal.earliest_start
    if path == "portfolio_password":
        return personal.portfolio_password or "N/A"
    if path == "hybrid_office":
        if personal.open_to_hybrid_office is None:
            return ""
        return "Yes" if personal.open_to_hybrid_office else "No"
    if path == "salary":
        return str(profile.preferences.min_salary or "")
    if path == "location":
        return ", ".join(p for p in (personal.city, personal.state) if p) or personal.country
    cur: Any = profile
    for part in path.split("."):
        cur = getattr(cur, part, "")
    return str(cur or "")


def _allowed_in(field_type: str, path: str) -> bool:
    if field_type in {"radio", "checkbox"}:
        return path in RADIO_OK
    if field_type == "select":
        return path in SELECT_OK
    return True


def resolve_value(
    *,
    label: str,
    name: str,
    field_type: str,
    profile: Profile,
    cover_letter: str,
    answer_bank: dict[str, str],
) -> tuple[str | None, str]:
    """Return (value, source). value None = unknown. SKIP = deliberately not auto-answered.

    source is the profile path that produced the value (e.g. "school"), which lets callers
    apply path-specific matching such as the school fallback.
    """
    blob = f"{label} {name}".strip()
    key = re.sub(r"\s+", " ", blob.lower()).strip()
    label_key = re.sub(r"\s+", " ", label.lower()).strip()

    for candidate in (label_key, key):
        if candidate in answer_bank and answer_bank[candidate]:
            return answer_bank[candidate], "answer_bank"
    for ak, av in answer_bank.items():
        if ak and ak in key and av:
            return av, "answer_bank"

    if field_type == "file":
        return RESUME, "resume_file"

    for pattern, path in RULES:
        if not pattern.search(blob):
            continue
        if path == SKIP:
            return SKIP, "eeo"
        if path == "cover_letter":
            return (cover_letter or None), "cover_letter"
        if path == "resume_file":
            return RESUME, "resume_file"
        if path not in QUESTION_OK and _is_question(label):
            return None, "question"
        if not _allowed_in(field_type, path):
            return None, "unknown"
        val = profile_fact(profile, path)
        return (val or None), path

    # Unmatched question prompts stay unknown instead of guessing.
    if _is_question(label):
        return None, "question"
    return None, "unknown"
