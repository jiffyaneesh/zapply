"""Tests for writing/CV style tailoring, PDF templates, LLM settings, and AI decision tracing.

Discovered by pytest via backend/pyproject.toml:40 (`testpaths = ["tests"]`).
No existing test file covers writing_style, cv_style, LLM settings persistence, or ai_traces.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.db import get_db, utcnow
from app.llm.router import LLMCallResult, LLMRouter, reset_llm
from app.main import create_app
from app.profile.schema import CvStyle, Profile, WorkExperience, WritingStyle
from app.tailor.pdf import render_resume_pdf
from app.trace import redact_text
from tests.conftest import sign_in


@pytest.fixture
def client() -> TestClient:
    with TestClient(create_app()) as test_client:
        sign_in(test_client)
        yield test_client


def _seed_job(title: str = "Staff Backend Engineer", company: str = "Acme", description: str = "") -> int:
    now = utcnow()
    with get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO jobs (external_id, ats, company, title, url, apply_url, description, first_seen_at, updated_at)
            VALUES (?, 'greenhouse', ?, ?, 'https://example.com/j', 'https://example.com/apply', ?, ?, ?)
            """,
            (f"ext-{title}-{now}", company, title, description, now, now),
        )
        return int(cur.lastrowid)


def test_profile_styles_roundtrip_and_schema_options(client: TestClient, profile: Profile):
    styled = profile.model_copy(
        update={
            "writing_style": WritingStyle(
                cover_letter_policy="always",
                tone="First-principles builder, understated",
                length="medium",
                themes=["distributed systems", "ownership"],
                avoid_phrases=["synergy", "passionate about"],
                custom_instructions="Keep sentences under 18 words.",
                sample_letter="I built a high-throughput queue at Analytical Engines.",
            ),
            "cv_style": CvStyle(
                template="executive",
                font="times",
                accent_color="teal",
                density="compact",
                bullet_style="Impact first, then architecture",
                max_bullets_per_role=3,
                section_order=["experience", "skills", "summary", "education"],
                custom_instructions="Emphasize latency reductions.",
            ),
        }
    )
    res = client.put("/api/profile", json=styled.model_dump())
    assert res.status_code == 200
    saved = res.json()
    assert saved["writing_style"]["cover_letter_policy"] == "always"
    assert saved["writing_style"]["sample_letter"].startswith("I built")
    assert saved["cv_style"]["template"] == "executive"
    assert saved["cv_style"]["max_bullets_per_role"] == 3

    schema = client.get("/api/profile/schema").json()
    assert len(schema["cv_templates"]) == 4
    assert len(schema["cover_letter_policies"]) == 3


@pytest.mark.parametrize("template", ["modern", "classic", "compact", "executive"])
def test_render_resume_pdf_all_templates(tmp_path: Path, profile: Profile, template: str):
    styled = profile.model_copy(
        update={
            "summary": "Systems engineer — ships reliable backends.",
            "skills": ["Python", "FastAPI", "PostgreSQL"],
            "cv_style": CvStyle(
                template=template,  # type: ignore[arg-type]
                font="helvetica" if template != "classic" else "times",
                accent_color="teal" if template == "executive" else "blue",
                density="compact" if template == "compact" else "balanced",
            ),
        }
    )
    out = render_resume_pdf(styled, tmp_path / f"{template}.pdf")
    raw = out.read_bytes()
    assert raw.startswith(b"%PDF")
    assert len(raw) > 800


def test_preview_pdf_endpoint(client: TestClient, profile: Profile):
    client.put("/api/profile", json=profile.model_dump())
    res = client.get("/api/profile/preview-pdf")
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/pdf"
    assert res.content.startswith(b"%PDF")


def test_tailor_honors_styles_cover_letter_policy_and_records_traces(
    client: TestClient, profile: Profile, monkeypatch: pytest.MonkeyPatch
):
    rich_profile = profile.model_copy(
        update={
            "summary": "Backend engineer focused on Python and SQLite.",
            "skills": ["Go", "Python", "FastAPI", "SQLite"],
            "work_experience": [
                WorkExperience(
                    company="Analytical Engines",
                    title="Engineer",
                    start_date="2022",
                    end_date="Present",
                    bullets=[
                        "Built FastAPI job orchestration cutting latency by 40%.",
                        "Maintained SQLite data pipelines.",
                    ],
                )
            ],
            "writing_style": WritingStyle(
                cover_letter_policy="auto",
                tone="Direct, crisp, technical",
                avoid_phrases=["passionate about"],
                sample_letter="Short sentences. Real proof.",
            ),
            "cv_style": CvStyle(template="modern", accent_color="blue", max_bullets_per_role=3),
        }
    )
    client.put("/api/profile", json=rich_profile.model_dump())
    job_id = _seed_job(
        title="Python Platform Engineer",
        company="Signal Labs",
        description="Looking for Python and FastAPI expertise. Please include a cover letter explaining your systems work.",
    )

    captured_prompt: dict[str, str] = {}

    def fake_complete_json_traced(self, system: str, user: str, *, smart: bool = False):
        captured_prompt["system"] = system
        captured_prompt["user"] = user
        payload = {
            "tailored": {
                "headline": "Python & FastAPI Platform Engineer",
                "summary": "Backend engineer shipping Python and FastAPI systems.",
                "skills": ["Python", "FastAPI", "SQLite", "Go"],
                "work_experience": [
                    {
                        "company": "Analytical Engines",
                        "title": "Engineer",
                        "start_date": "2022",
                        "end_date": "Present",
                        "location": "",
                        "bullets": [
                            "Architected FastAPI job orchestration cutting latency by 40%.",
                            "Operated SQLite data pipelines.",
                        ],
                    }
                ],
            },
            "decisions": [
                {
                    "target": "skills",
                    "action": "reordered",
                    "reason": "Moved Python and FastAPI first to match JD core stack.",
                },
                {
                    "target": "work[0].bullets[0]",
                    "action": "rephrased",
                    "reason": "Aligned phrasing to action-verb CV style while keeping verified 40% metric.",
                },
            ],
            "cover_letter_needed": True,
            "cover_letter_rationale": "JD explicitly requests a cover letter explaining systems work.",
            "cover_letter": "At Analytical Engines I cut FastAPI orchestration latency by 40%. Signal Labs needs that exact focus.",
        }
        return payload, LLMCallResult(
            text=json.dumps(payload),
            provider="gemini",
            model="gemini-3.5-flash",
            latency_ms=420,
        )

    monkeypatch.setattr(LLMRouter, "has_gemini", property(lambda self: True))
    monkeypatch.setattr(LLMRouter, "complete_json_traced", fake_complete_json_traced)

    res = client.post(f"/api/jobs/{job_id}/tailor?mode=honest")
    assert res.status_code == 200
    body = res.json()

    assert "Direct, crisp, technical" in captured_prompt["system"]
    assert "Short sentences. Real proof." in captured_prompt["user"]
    assert body["cover_letter_needed"] is True
    assert "JD explicitly requests" in body["cover_letter_rationale"]
    assert len(body["decisions"]) >= 2
    assert body["honesty"]["ok"] is True

    skills_diff = next(d for d in body["diff"] if d["path"] == "skills")
    assert "Python and FastAPI" in skills_diff["reason"]

    edited = client.put(
        f"/api/tailors/{job_id}",
        json={"cover_letter": "Updated manual cover letter.", "rerender_pdf": True},
    )
    assert edited.status_code == 200
    assert edited.json()["cover_letter"] == "Updated manual cover letter."

    traces = client.get(f"/api/jobs/{job_id}/traces").json()
    stages = {t["stage"] for t in traces}
    assert {"tailor", "honesty_gate", "pdf_render", "human_review"} <= stages


def test_cover_letter_policy_never_skips_letter(client: TestClient, profile: Profile):
    styled = profile.model_copy(
        update={
            "summary": "Engineer",
            "skills": ["Python"],
            "writing_style": WritingStyle(cover_letter_policy="never"),
        }
    )
    client.put("/api/profile", json=styled.model_dump())
    job_id = _seed_job(description="Please include a cover letter.")

    res = client.post(f"/api/jobs/{job_id}/tailor?mode=off")
    assert res.status_code == 200
    body = res.json()
    assert body["cover_letter_needed"] is False
    assert body["cover_letter"] == ""
    assert "never" in body["cover_letter_rationale"].lower()


def test_llm_settings_masking_and_redaction(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("GROQ_MODEL", "openai/gpt-oss-120b")
    reset_llm()

    put = client.put(
        "/api/settings/llm",
        json={
            "groq_api_key": "gsk_fake_test_key_1234567890",
            "groq_model": "llama-3.3-70b-versatile",
        },
    )
    assert put.status_code == 200
    data = put.json()
    assert data["groq"] is True
    assert data["groq_model"] == "llama-3.3-70b-versatile"
    assert "1234567890" not in json.dumps(data)
    assert data["groq_masked"].startswith("gsk_")
    with get_db() as conn:
        stored = conn.execute("SELECT groq_key_enc FROM user_llm").fetchone()["groq_key_enc"]
    assert stored and "gsk_fake_test_key_1234567890" not in stored

    traces = client.get("/api/traces").json()
    assert "gsk_fake_test_key_1234567890" not in json.dumps(traces)
    assert redact_text("key gsk_fake_test_key_1234567890 leaked") == "key [REDACTED] leaked"
    reset_llm()
