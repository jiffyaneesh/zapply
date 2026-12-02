from __future__ import annotations

from app.apply.choices import pick_many, pick_option, pick_school_option, split_values


def test_exact_match_ignores_case_and_punctuation() -> None:
    assert pick_option(["Select…", "LinkedIn", "Referral"], "linkedin") == 1
    assert pick_option(["University of California, Berkeley"], "University of California Berkeley") == 0


def test_yes_no_matches_first_word_only() -> None:
    options = ["Yes, I consent", "No, I do not consent"]
    assert pick_option(options, "Yes") == 0
    assert pick_option(options, "No") == 1


def test_no_does_not_match_not_applicable() -> None:
    assert pick_option(["Not applicable", "Maybe"], "No") is None


def test_ambiguous_fuzzy_match_returns_none() -> None:
    assert pick_option(["2026 Spring", "2026 Fall"], "2026") is None


def test_unique_fuzzy_match_is_accepted() -> None:
    assert pick_option(["2026 Spring", "2027 Fall"], "2026") == 0


def test_empty_value_never_matches() -> None:
    assert pick_option(["", "Yes"], "") is None


def test_school_falls_back_to_other_when_form_allows_it() -> None:
    options = ["Stanford University", "Did not attend university", "Other - School Not Listed"]
    question = 'Which university? Please select "Other (School Not Listed)" if your school is not listed.'
    assert pick_school_option(options, "Tiny Regional College", question=question) == 2
    assert pick_school_option(options, "Stanford University", question=question) == 0


def test_school_without_escape_hatch_is_left_for_the_human() -> None:
    options = ["Stanford University", "Other - School Not Listed"]
    assert pick_school_option(options, "Tiny Regional College", question="Which university did you attend?") is None


def test_pick_many_and_split() -> None:
    assert split_values("English; Spanish, French") == ["English", "Spanish", "French"]
    assert pick_many(["English (ENG)", "Spanish (ESP)", "Hindi"], "english; hindi") == [0, 2]
