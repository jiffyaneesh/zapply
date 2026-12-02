from __future__ import annotations

from pathlib import Path

import pytest

from app.config import get_settings
from app.db import init_db
from app.profile.schema import Education, PersonalInfo, Preferences, Profile, WorkExperience

FIXTURES = Path(__file__).resolve().parents[1] / "data" / "fixtures"


@pytest.fixture(autouse=True)
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Every test gets its own SQLite file; the developer's real DB is never touched."""
    db_path = tmp_path / "zapply.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    assert get_settings().database_path == db_path
    init_db()
    return db_path


@pytest.fixture(autouse=True)
def no_llm_drafts(monkeypatch: pytest.MonkeyPatch) -> None:
    """Fill must never call a real LLM from tests."""

    async def no_draft(*_args: object, **_kwargs: object) -> None:
        return None

    monkeypatch.setattr("app.apply.filler.draft_answer", no_draft)


@pytest.fixture
def profile() -> Profile:
    return Profile(
        personal=PersonalInfo(
            first_name="Ada",
            last_name="Lovelace",
            email="ada@example.com",
            phone="4155550100",
            city="San Francisco",
            state="CA",
            country="United States",
            linkedin_url="https://linkedin.com/in/ada",
            referral_source="LinkedIn",
        ),
        work_experience=[WorkExperience(company="Analytical Engines", title="Engineer", end_date="Present")],
        education=[Education(school="Stanford University", degree="BS", end_date="2023")],
        preferences=Preferences(work_authorized_us=True, needs_sponsorship=False),
    )


@pytest.fixture
def fixture_url():
    def build(name: str) -> str:
        path = FIXTURES / name
        assert path.exists(), path
        return path.as_uri()

    return build
