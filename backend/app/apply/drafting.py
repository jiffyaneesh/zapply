from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from app.llm.router import get_llm
from app.profile.schema import Profile
from app.trace import record_trace

logger = logging.getLogger(__name__)

NEEDS_INPUT = "NEEDS_INPUT"
MAX_DRAFT_CHARS = 900
MAX_DRAFTS_PER_FORM = 6

SYSTEM = (
    "You answer one job application question for the candidate. "
    "Use ONLY facts present in CANDIDATE. Write 2-4 plain sentences in first person. "
    "Follow WRITING_STYLE tone and avoid any phrases in avoid_phrases. "
    "Never invent employers, titles, dates, tools, metrics or motivations the candidate did not state. "
    f"If CANDIDATE facts cannot answer the question, reply with exactly {NEEDS_INPUT}."
)


def _candidate_facts(profile: Profile) -> dict[str, Any]:
    return {
        "headline": profile.headline,
        "summary": profile.summary[:800],
        "skills": profile.skills[:40],
        "roles": [
            {"title": w.title, "company": w.company, "bullets": w.bullets[:4]}
            for w in profile.work_experience[:4]
        ],
    }


def _build_user_prompt(question: str, job: dict[str, Any], profile: Profile) -> str:
    ws = profile.writing_style
    return json.dumps(
        {
            "question": question,
            "job": {
                "title": job.get("title") or "",
                "company": job.get("company") or "",
                "description": (job.get("description") or "")[:1500],
            },
            "WRITING_STYLE": {
                "tone": ws.tone,
                "themes": ws.themes,
                "avoid_phrases": ws.avoid_phrases,
                "custom_instructions": ws.custom_instructions,
            },
            "CANDIDATE": _candidate_facts(profile),
        },
        ensure_ascii=False,
    )


def clean_draft(raw: str) -> str | None:
    text = (raw or "").strip().strip('"').strip()
    if not text or text.upper().startswith(NEEDS_INPUT):
        return None
    return text[:MAX_DRAFT_CHARS]


def _call_llm(question: str, job: dict[str, Any], profile: Profile) -> str | None:
    llm = get_llm()
    if not (llm.has_gemini or llm.has_groq):
        return None
    job_id = int(job["id"]) if job.get("id") is not None else None
    try:
        meta = llm.complete_smart_traced(SYSTEM, _build_user_prompt(question, job, profile))
    except Exception as exc:
        # Best-effort: an unanswered question stays a blocker instead of failing the whole fill.
        logger.warning("draft_failed question=%r error=%s", question[:80], type(exc).__name__)
        record_trace(
            job_id=job_id,
            stage="draft_answer",
            provider="llm",
            status="error",
            summary=f"Could not draft answer for '{question[:70]}'",
            rationale=f"{type(exc).__name__}: {str(exc)[:160]}",
            details={"question": question[:160]},
        )
        return None
    cleaned = clean_draft(meta.text)
    record_trace(
        job_id=job_id,
        stage="draft_answer",
        provider=meta.provider,
        model=meta.model,
        latency_ms=meta.latency_ms,
        status="fallback" if meta.fallback_from else "ok",
        summary=(
            f"Drafted answer for '{question[:70]}' (awaiting human review)"
            if cleaned
            else f"Refused to guess '{question[:70]}' — requested human input"
        ),
        rationale=(
            f"Used '{profile.writing_style.tone}' writing style; never auto-submitted."
            if cleaned
            else "Candidate profile lacked verified facts for this question (NEEDS_INPUT)."
        ),
        details={
            "question": question[:160],
            "draft_preview": (cleaned or "")[:240],
            "fallback_from": meta.fallback_from,
        },
    )
    return cleaned


async def draft_answer(question: str, job: dict[str, Any], profile: Profile) -> str | None:
    """Grounded draft for one free-text question. None = needs the candidate's input."""
    return await asyncio.to_thread(_call_llm, question, job, profile)
