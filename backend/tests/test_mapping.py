from __future__ import annotations

import pytest

from app.apply.mapping import RESUME, SKIP, resolve_value
from app.profile.schema import Profile


def resolve(profile: Profile, label: str, field_type: str = "text", bank: dict[str, str] | None = None):
    return resolve_value(
        label=label,
        name="",
        field_type=field_type,
        profile=profile,
        cover_letter="cover",
        answer_bank=bank or {},
    )


@pytest.mark.parametrize(
    ("label", "expected"),
    [
        ("First Name", "Ada"),
        ("Legal Name", "Ada Lovelace"),
        ("Email", "ada@example.com"),
        ("Phone Number", "4155550100"),
        ("Current location", "San Francisco, CA"),
        ("Where are you currently located?", "San Francisco, CA"),
        ("Current company", "Analytical Engines"),
        ("LinkedIn URL", "https://linkedin.com/in/ada"),
    ],
)
def test_profile_facts_land_in_text_fields(profile: Profile, label: str, expected: str) -> None:
    value, _source = resolve(profile, label)
    assert value == expected


def test_work_auth_beats_country(profile: Profile) -> None:
    value, source = resolve(profile, "Are you authorized to work in the country for which you applied?", "radio")
    assert (value, source) == ("Yes", "work_auth")


def test_sponsorship_answer_is_no(profile: Profile) -> None:
    value, _ = resolve(profile, "Will you now or in the future require sponsorship for employment visa status?", "radio")
    assert value == "No"


def test_eeo_is_never_auto_answered(profile: Profile) -> None:
    assert resolve(profile, "Hispanic/Latino")[0] == SKIP
    assert resolve(profile, "Gender", "select")[0] == SKIP


def test_graduation_year_comes_from_education(profile: Profile) -> None:
    assert resolve(profile, "Please include your intended graduation year for the degree you completed.", "select")[0] == "2023"


def test_school_question_maps_to_school(profile: Profile) -> None:
    value, source = resolve(profile, "Which university are you currently attending or did you last attend?", "select")
    assert (value, source) == ("Stanford University", "school")


def test_referral_uses_profile_default(profile: Profile) -> None:
    assert resolve(profile, "Please tell us how you heard about this opportunity.", "select")[0] == "LinkedIn"


def test_portfolio_password_uses_default_not_the_website(profile: Profile) -> None:
    profile.personal.website = "https://ada.dev"
    value, source = resolve(
        profile, "Please share your portfolio password if any of your projects are protected."
    )
    assert (value, source) == ("N/A", "portfolio_password")


def test_please_state_is_not_the_state_field(profile: Profile) -> None:
    assert resolve(profile, "Please state your reason for applying")[0] is None


def test_yes_no_questions_never_receive_profile_text(profile: Profile) -> None:
    value, _ = resolve(profile, "Are you willing to relocate to a new city?", "radio")
    assert value is None


def test_current_company_blank_when_last_job_ended(profile: Profile) -> None:
    profile.work_experience[0].end_date = "2022"
    assert resolve(profile, "Current company")[0] is None


def test_answer_bank_overrides_profile(profile: Profile) -> None:
    value, source = resolve(profile, "Email", bank={"email": "other@example.com"})
    assert (value, source) == ("other@example.com", "answer_bank")


def test_file_fields_get_the_resume(profile: Profile) -> None:
    assert resolve(profile, "Resume/CV", "file") == (RESUME, "resume_file")
