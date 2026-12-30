from __future__ import annotations

from pathlib import Path

import pytest

from app.config import get_settings
from app.db import init_db
from app.profile.schema import Education, PersonalInfo, Preferences, Profile, WorkExperience

FIXTURES = Path(__file__).resolve().parents[1] / "data" / "fixtures"


TEST_ORIGIN = "http://localhost:5173"
TEST_PASSWORD = "river stone lantern path"
TEST_EMAIL = "ada@example.com"


@pytest.fixture(autouse=True)
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Every test gets its own SQLite file; the developer's real DB is never touched."""
    db_path = tmp_path / "zapply.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_path))
    monkeypatch.setenv("ZAPPLY_SECRET", "test-secret-not-for-production")
    monkeypatch.setenv("ZAPPLY_PUBLIC_URL", TEST_ORIGIN)
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    assert get_settings().database_path == db_path
    init_db()
    return db_path


def auth_headers() -> dict[str, str]:
    return {"Origin": TEST_ORIGIN, "X-Zapply-Csrf": "1"}


def token_from_mail(body: str) -> str:
    marker = "#token="
    if marker not in body:
        raise AssertionError(f"mail has no token: {body}")
    return body.split(marker, 1)[1].split()[0]


def sign_in(client, email: str = TEST_EMAIL, password: str = TEST_PASSWORD) -> dict:
    """Create a verified session. Safe to call again on a second client for the same account."""
    from app.auth.mailer import enable_test_outbox

    client.headers.update(auth_headers())
    login = client.post("/api/auth/login", json={"email": email, "password": password})
    if login.status_code == 200:
        return login.json()
    outbox = enable_test_outbox()
    signed = client.post(
        "/api/auth/signup",
        json={"email": email, "password": password, "displayName": "Ada"},
    )
    assert signed.status_code == 202, signed.text
    token = token_from_mail(outbox[-1]["body"])
    verified = client.post("/api/auth/verify", json={"token": token})
    assert verified.status_code == 200, verified.text
    return verified.json()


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
