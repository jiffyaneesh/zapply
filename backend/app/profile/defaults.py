"""Seed the answer bank from known profile facts so common ATS questions need no typing.

Callers: app.api.routes (PUT /profile, POST /profile/seed-defaults, parse-resume),
and fill paths that want fewer gaps. No prior seed helper exists in the repo.
Schema: Profile.answer_bank is dict[str, str]; PersonalInfo carries earliest_start,
portfolio_password, open_to_hybrid_office. User asked to maximize automation and
reduce manual labour with a robust profile model.
"""

from __future__ import annotations

from app.profile.schema import Profile


def _yes_no(flag: bool) -> str:
    return "Yes" if flag else "No"


def seed_answer_bank(profile: Profile) -> Profile:
    """Fill gaps in answer_bank from preferences and defaults. Never overwrite user answers."""
    bank = dict(profile.answer_bank)
    prefs = profile.preferences
    personal = profile.personal

    seeds: dict[str, str] = {
        "are you authorized to work": _yes_no(prefs.work_authorized_us),
        "legally authorized to work": _yes_no(prefs.work_authorized_us),
        "authorized to work in the country": _yes_no(prefs.work_authorized_us),
        "require sponsorship": _yes_no(prefs.needs_sponsorship),
        "require visa sponsorship": _yes_no(prefs.needs_sponsorship),
        "sponsorship for employment visa": _yes_no(prefs.needs_sponsorship),
        "portfolio password": personal.portfolio_password or "N/A",
        "password protected": personal.portfolio_password or "N/A",
        "upcoming offer deadlines": "No",
        "anticipate any upcoming offer": "No",
    }
    if personal.earliest_start:
        seeds["when can you start"] = personal.earliest_start
        seeds["earliest start"] = personal.earliest_start
        seeds["available to start"] = personal.earliest_start
    if personal.open_to_hybrid_office is not None:
        seeds["work from a local office"] = _yes_no(personal.open_to_hybrid_office)
        seeds["hybrid"] = _yes_no(personal.open_to_hybrid_office)
        seeds["three days per week"] = _yes_no(personal.open_to_hybrid_office)
    if personal.referral_source:
        seeds["how you heard"] = personal.referral_source
        seeds["heard about"] = personal.referral_source
        seeds["referral source"] = personal.referral_source

    for key, value in seeds.items():
        if value and key not in bank:
            bank[key] = value

    return profile.model_copy(update={"answer_bank": bank})
