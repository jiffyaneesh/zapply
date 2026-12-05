"""Browser e2e: real Chromium against local fixtures that mirror Lever and Ashby markup."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from app.apply.filler import run_fill, run_submit
from app.profile.schema import Profile
from app.tailor.pdf import render_resume_pdf

JOB = {"title": "Designer", "company": "Fixture Co", "description": "Design things."}

OFFER_Q = "do you have any, or anticipate any upcoming offer deadlines?"
PASSWORD_Q = "please share your portfolio password if any of your projects are password protected [n/a if no password needed]."
PROJECT_Q = "what is the most challenging project you have designed for and what did you learn?"
OFFICE_Q = "are you able to work from a local office three days per week?"
START_Q = "when can you start a new role?"
ATTEST_Q = "i hereby certify that the answers given by me are true and correct to the best of my knowledge."


def with_bank(profile: Profile, bank: dict[str, str]) -> Profile:
    return profile.model_copy(update={"answer_bank": bank})


async def fill(url: str, profile: Profile, tmp_path: Path) -> dict[str, Any]:
    pdf = tmp_path / "resume.pdf"
    render_resume_pdf(profile, pdf)
    return await run_fill(
        url,
        profile=profile,
        cover_letter="",
        resume_pdf=pdf,
        artifact_dir=tmp_path / "artifacts",
        job=JOB,
    )


async def submit(url: str, profile: Profile, tmp_path: Path) -> dict[str, Any]:
    pdf = tmp_path / "resume.pdf"
    render_resume_pdf(profile, pdf)
    return await run_submit(
        url,
        profile=profile,
        cover_letter="",
        resume_pdf=pdf,
        artifact_dir=tmp_path / "artifacts",
    )


def by_label(entries: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    return {e["label"].lower(): e for e in entries}


# Portfolio password is seeded from profile.personal.portfolio_password ("N/A" by default).
LEVER_ANSWERS = {OFFER_Q: "No", PROJECT_Q: "Redesigned checkout; conversion rose."}
LEVER_MISSING = set(LEVER_ANSWERS)  # password no longer a gap
ASHBY_ANSWERS = {OFFICE_Q: "Yes", START_Q: "07/01/2026", ATTEST_Q: "yes"}


async def test_lever_fill_resolves_cards_and_reports_only_real_gaps(profile, fixture_url, tmp_path):
    result = await fill(fixture_url("lever_form.html"), profile, tmp_path)

    filled = by_label(result["filled"])
    assert filled["full name"]["value"] == "Ada Lovelace"
    assert filled["current location"]["value"] == "San Francisco, CA"
    assert filled["current company"]["value"] == "Analytical Engines"
    # Radio group answered from the question text, not the "Yes"/"No" option labels.
    work_auth = next(v for k, v in filled.items() if k.startswith("are you legally authorized"))
    assert (work_auth["type"], work_auth["value"]) == ("radio", "Yes")
    school = next(v for k, v in filled.items() if k.startswith("which university"))
    assert school["value"] == "Stanford University"
    grad = next(v for k, v in filled.items() if k.startswith("please include your intended graduation"))
    assert grad["value"] == "2023"
    referral = next(v for k, v in filled.items() if "heard about" in k)
    assert referral["value"] == "LinkedIn"

    # Only questions the profile cannot answer remain, and none is a bare "Yes"/"No" label.
    assert set(by_label(result["missing"])) == LEVER_MISSING
    assert PASSWORD_Q not in by_label(result["missing"])
    assert result["status"] == "needs_input"
    assert result["approval_code"] is None
    offer = by_label(result["missing"])[OFFER_Q]
    assert offer["options"] == ["Yes", "No"]


async def test_lever_answers_make_it_ready_and_submit_is_confirmed(profile, fixture_url, tmp_path):
    full = with_bank(profile, LEVER_ANSWERS)
    url = fixture_url("lever_form.html")

    filled = await fill(url, full, tmp_path)
    assert filled["status"] == "ready_submit", filled["missing"]
    assert filled["approval_code"]

    outcome = await submit(url, full, tmp_path)
    assert outcome["status"] == "submitted", outcome


async def test_submit_refuses_when_the_form_no_longer_matches_the_review(profile, fixture_url, tmp_path):
    outcome = await submit(fixture_url("lever_form.html"), profile, tmp_path)
    assert outcome["status"] == "failed"
    assert "form changed since review" in outcome["error"]


async def test_server_rejection_is_failed_not_submitted(profile, fixture_url, tmp_path):
    full = with_bank(profile, LEVER_ANSWERS)
    outcome = await submit(fixture_url("lever_form.html") + "?reject=1", full, tmp_path)
    assert outcome["status"] == "failed"
    assert "rejected" in outcome["error"]


async def test_silent_click_is_unconfirmed_never_submitted(profile, fixture_url, tmp_path):
    full = with_bank(profile, LEVER_ANSWERS)
    outcome = await submit(fixture_url("lever_form.html") + "?silent=1", full, tmp_path)
    assert outcome["status"] == "unconfirmed"


async def test_ashby_fill_handles_yesno_combobox_date_and_consent(profile, fixture_url, tmp_path):
    result = await fill(fixture_url("ashby_form.html"), profile, tmp_path)

    filled = by_label(result["filled"])
    assert filled["legal name"]["value"] == "Ada Lovelace"
    location = filled["where are you currently located?"]
    assert location["type"] == "combobox"
    assert location["value"].startswith("San Francisco, California")
    auth = next(v for k, v in filled.items() if k.startswith("are you authorized"))
    assert (auth["type"], auth["value"]) == ("yesno", "Yes")
    sponsor = next(v for k, v in filled.items() if "sponsorship" in k)
    assert sponsor["value"] == "No"

    assert set(by_label(result["missing"])) == set(ASHBY_ANSWERS)
    assert result["status"] == "needs_input"


async def test_ashby_answers_make_it_ready_and_submit_is_confirmed(profile, fixture_url, tmp_path):
    full = with_bank(profile, ASHBY_ANSWERS)
    url = fixture_url("ashby_form.html")

    filled = await fill(url, full, tmp_path)
    assert filled["status"] == "ready_submit", filled["missing"]

    outcome = await submit(url, full, tmp_path)
    assert outcome["status"] == "submitted", outcome
