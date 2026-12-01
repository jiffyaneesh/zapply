"""ponytail: tailor + honesty + pdf without requiring LLM keys."""

from __future__ import annotations

import sys

from app.db import init_db
from app.profile.schema import Profile, PersonalInfo, Preferences, WorkExperience
from app.tailor.engine import tailor_for_job
from app.tailor.honesty import honesty_check


def main() -> int:
    init_db()
    profile = Profile(
        personal=PersonalInfo(first_name="Ada", last_name="Lovelace", email="ada@example.com"),
        headline="Software Engineer",
        summary="Backend engineer building APIs in Python.",
        skills=["Python", "FastAPI", "PostgreSQL"],
        work_experience=[
            WorkExperience(
                company="Acme",
                title="Software Engineer",
                start_date="2022",
                end_date="2025",
                bullets=["Built payment APIs in Python", "Reduced latency 20%"],
            )
        ],
        preferences=Preferences(titles=["Software Engineer"], remote_ok=True),
        raw_resume_text="Built payment APIs in Python. Reduced latency 20%.",
    )
    # Invented employer must fail honesty
    bad = profile.model_copy(deep=True)
    bad.work_experience[0].company = "FakeCorp"
    assert honesty_check(profile, bad)["ok"] is False

    job = {
        "id": 999001,
        "title": "Backend Engineer",
        "company": "Linear",
        "location": "Remote",
        "description": "We need Python FastAPI PostgreSQL engineers.",
    }
    result = tailor_for_job(profile, job, mode="off")
    assert result["pdf_path"]
    assert result["cover_letter"]
    print("smoke_tailor ok:", len(result["diff"]), "diffs; pdf", result["pdf_path"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
