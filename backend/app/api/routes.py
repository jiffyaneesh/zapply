from __future__ import annotations

from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.apply.batch import BatchBusy, BatchRegistry, BatchRunner
from app.auth.context import current_user_id, user_scope
from app.auth.paths import contained_file, user_root
from app.apply.runner import (
    ApplyBlocked,
    answer_missing,
    fill_application,
    resolve_unconfirmed,
    submit_application,
)
from app.config import get_settings
from app.db import get_db, loads, dumps, utcnow
from app.discover.crawl import crawl_all, seed_companies
from app.llm.router import get_llm, get_llm_settings_public, update_llm_settings
from app.match.scorer import score_unscored
from app.profile.defaults import seed_answer_bank
from app.profile import options as profile_options
from app.profile.readiness import check_readiness
from app.profile.schema import Profile, empty_profile
from app.tailor.engine import parse_resume_text, tailor_for_job
from app.tailor.pdf import preview_pdf_path, render_resume_pdf, tailor_pdf_path
from app.trace import list_traces, record_trace

SUPPORTED_ATS = ("greenhouse", "lever", "ashby")

router = APIRouter()
TailorMode = Literal["off", "honest", "aggressive"]


def load_profile() -> Profile:
    user_id = current_user_id()
    with get_db() as conn:
        row = conn.execute("SELECT data_json FROM profiles WHERE user_id = ?", (user_id,)).fetchone()
    if not row:
        return empty_profile()
    return Profile.model_validate(loads(row["data_json"]))


def save_profile(profile: Profile) -> Profile:
    user_id = current_user_id()
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO profiles (user_id, data_json, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at
            """,
            (user_id, dumps(profile.model_dump()), utcnow()),
        )
    return profile


@router.get("/health")
def health() -> dict[str, Any]:
    """Public liveness. Catalog counts only — never LLM key status."""
    with get_db() as conn:
        jobs = conn.execute("SELECT COUNT(*) AS c FROM jobs").fetchone()["c"]
        companies = conn.execute("SELECT COUNT(*) AS c FROM companies").fetchone()["c"]
    return {"ok": True, "jobs": jobs, "companies": companies}


@router.get("/profile")
def get_profile() -> dict[str, Any]:
    return load_profile().model_dump()


@router.put("/profile")
def put_profile(body: Profile) -> dict[str, Any]:
    return save_profile(seed_answer_bank(body)).model_dump()


@router.get("/profile/readiness")
def profile_readiness() -> dict[str, Any]:
    return dict(check_readiness(load_profile()))


@router.get("/profile/schema")
def profile_field_schema() -> dict[str, Any]:
    """Dropdown option lists for the profile editor — single source of truth with options.py."""
    return {
        "countries": profile_options.COUNTRIES,
        "us_states": profile_options.US_STATES,
        "referral_sources": profile_options.REFERRAL_SOURCES,
        "degrees": profile_options.DEGREES,
        "yes_no": profile_options.YES_NO,
        "cover_letter_policies": profile_options.COVER_LETTER_POLICIES,
        "writing_tones": profile_options.WRITING_TONES,
        "letter_lengths": profile_options.LETTER_LENGTHS,
        "cv_templates": profile_options.CV_TEMPLATES,
        "cv_fonts": profile_options.CV_FONTS,
        "cv_accents": profile_options.CV_ACCENTS,
        "cv_densities": profile_options.CV_DENSITIES,
        "cv_sections": profile_options.CV_SECTIONS,
    }


@router.get("/profile/preview-pdf")
def profile_preview_pdf() -> FileResponse:
    """Render the current master profile using the user's chosen CV style."""
    profile = load_profile()
    dest = preview_pdf_path()
    render_resume_pdf(profile, dest)
    return FileResponse(dest, media_type="application/pdf", filename="zapply-master-cv-preview.pdf")


class LlmSettingsUpdate(BaseModel):
    groq_api_key: str | None = None
    gemini_api_key: str | None = None
    groq_model: str | None = None
    gemini_model: str | None = None
    clear_groq: bool = False
    clear_gemini: bool = False


class LlmTestRequest(BaseModel):
    provider: Literal["groq", "gemini", "both"] = "both"


@router.get("/settings/llm")
def get_llm_settings() -> dict[str, Any]:
    return get_llm_settings_public()


@router.put("/settings/llm")
def put_llm_settings(body: LlmSettingsUpdate) -> dict[str, Any]:
    updated = update_llm_settings(
        groq_api_key=body.groq_api_key,
        gemini_api_key=body.gemini_api_key,
        groq_model=body.groq_model,
        gemini_model=body.gemini_model,
        clear_groq=body.clear_groq,
        clear_gemini=body.clear_gemini,
    )
    record_trace(
        stage="settings",
        provider="system",
        status="ok",
        summary=(
            f"Updated LLM config (Groq: {'on' if updated['groq'] else 'off'} [{updated['groq_model']}], "
            f"Gemini: {'on' if updated['gemini'] else 'off'} [{updated['gemini_model']}])"
        ),
        rationale="Saved API keys/models locally and reloaded router immediately.",
        details={
            "groq": updated["groq"],
            "gemini": updated["gemini"],
            "groq_model": updated["groq_model"],
            "gemini_model": updated["gemini_model"],
        },
    )
    return updated


@router.post("/settings/llm/test")
def test_llm_settings(body: LlmTestRequest | None = None) -> dict[str, Any]:
    req = body or LlmTestRequest()
    llm = get_llm()
    targets: list[Literal["groq", "gemini"]] = (
        ["groq", "gemini"] if req.provider == "both" else [req.provider]
    )
    results: dict[str, Any] = {}
    for target in targets:
        res = llm.test_provider(target)
        results[target] = res
        record_trace(
            stage="llm_test",
            provider=target,
            model=res["model"],
            latency_ms=res["latency_ms"],
            status="ok" if res["ok"] else "error",
            summary=(
                f"{target.title()} ({res['model']}) responded in {res['latency_ms']}ms"
                if res["ok"]
                else f"{target.title()} ({res['model']}) connection test failed"
            ),
            rationale=res.get("error") or "Verified JSON completion round-trip.",
            details=res,
        )
    return {"results": results, "llm": get_llm_settings_public()}


@router.get("/traces")
def get_traces(
    job_id: int | None = Query(default=None),
    stage: str | None = Query(default=None),
    limit: int = Query(default=60, ge=1, le=200),
) -> list[dict[str, Any]]:
    return list_traces(job_id=job_id, stage=stage, limit=limit)


@router.get("/jobs/{job_id}/traces")
def get_job_traces(
    job_id: int,
    limit: int = Query(default=60, ge=1, le=200),
) -> list[dict[str, Any]]:
    return list_traces(job_id=job_id, limit=limit)


@router.post("/profile/seed-defaults")
def profile_seed_defaults() -> dict[str, Any]:
    """Re-seed the answer bank from current profile facts without wiping user overrides."""
    return save_profile(seed_answer_bank(load_profile())).model_dump()


@router.post("/profile/parse-resume")
def profile_parse_resume(body: dict[str, str]) -> dict[str, Any]:
    text = (body.get("text") or "").strip()
    if len(text) < 40:
        raise HTTPException(400, "Paste resume text (min ~40 chars)")
    try:
        parsed = parse_resume_text(text)
    except Exception as exc:
        raise HTTPException(502, f"Parse failed: {exc}") from exc
    # Keep existing prefs / writing_style / cv_style / answer_bank
    current = load_profile()
    parsed.preferences = current.preferences
    parsed.writing_style = current.writing_style
    parsed.cv_style = current.cv_style
    parsed.answer_bank = current.answer_bank
    # Keep automation defaults the user already set when the resume parse omits them.
    parsed.personal.earliest_start = parsed.personal.earliest_start or current.personal.earliest_start
    parsed.personal.portfolio_password = (
        parsed.personal.portfolio_password or current.personal.portfolio_password or "N/A"
    )
    if parsed.personal.open_to_hybrid_office is None:
        parsed.personal.open_to_hybrid_office = current.personal.open_to_hybrid_office
    parsed.personal.referral_source = parsed.personal.referral_source or current.personal.referral_source
    return save_profile(seed_answer_bank(parsed)).model_dump()


@router.post("/discover/seed")
def discover_seed() -> dict[str, Any]:
    n = seed_companies()
    with get_db() as conn:
        count = conn.execute("SELECT COUNT(*) AS c FROM companies").fetchone()["c"]
    return {"seeded": n, "companies": count}


@router.post("/discover/crawl")
async def discover_crawl() -> dict[str, Any]:
    return await crawl_all()


@router.get("/companies")
def list_companies() -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, name, ats, board_token FROM companies ORDER BY name"
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/companies")
def add_company(body: dict[str, str]) -> dict[str, Any]:
    name = body.get("name", "").strip()
    ats = body.get("ats", "").strip().lower()
    token = body.get("board_token", "").strip()
    if not name or not ats or not token:
        raise HTTPException(400, "name, ats, board_token required")
    if ats not in {"greenhouse", "lever", "ashby"}:
        raise HTTPException(400, "ats must be greenhouse|lever|ashby")
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO companies (name, ats, board_token)
            VALUES (?, ?, ?)
            ON CONFLICT(ats, board_token) DO UPDATE SET name = excluded.name
            """,
            (name, ats, token),
        )
        row = conn.execute(
            "SELECT id, name, ats, board_token FROM companies WHERE ats = ? AND board_token = ?",
            (ats, token),
        ).fetchone()
    return dict(row)


@router.get("/jobs")
def list_jobs(
    min_score: int | None = Query(default=None),
    q: str | None = None,
    ats: str | None = None,
    limit: int = Query(default=50, le=200),
    offset: int = 0,
) -> dict[str, Any]:
    clauses = ["1=1"]
    params: list[Any] = []
    if min_score is not None:
        clauses.append("COALESCE(m.score, -1) >= ?")
        params.append(min_score)
    if q:
        clauses.append("(j.title LIKE ? OR j.company LIKE ? OR j.location LIKE ?)")
        like = f"%{q}%"
        params.extend([like, like, like])
    if ats:
        clauses.append("j.ats = ?")
        params.append(ats)
    where = " AND ".join(clauses)
    params.extend([limit, offset])
    user_id = current_user_id()
    with get_db() as conn:
        total = conn.execute(
            f"""
            SELECT COUNT(*) AS c FROM jobs j
            LEFT JOIN matches m ON m.job_id = j.id AND m.user_id = ?
            WHERE {where}
            """,
            [current_user_id(), *params[:-2]],
        ).fetchone()["c"]
        rows = conn.execute(
            f"""
            SELECT j.id, j.external_id, j.ats, j.company, j.title, j.location, j.remote,
                   j.url, j.apply_url, j.updated_at,
                   m.score, m.verdict, m.reasons_json
            FROM jobs j
            LEFT JOIN matches m ON m.job_id = j.id AND m.user_id = ?
            WHERE {where}
            ORDER BY COALESCE(m.score, -1) DESC, j.updated_at DESC
            LIMIT ? OFFSET ?
            """,
            [user_id, *params],
        ).fetchall()
    items = []
    for r in rows:
        item = dict(r)
        item["remote"] = bool(item.get("remote"))
        item["reasons"] = loads(item.pop("reasons_json", None), [])
        items.append(item)
    return {"total": total, "items": items}


@router.get("/jobs/{job_id}")
def get_job(job_id: int) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT j.*, m.score, m.verdict, m.reasons_json
            FROM jobs j
            LEFT JOIN matches m ON m.job_id = j.id AND m.user_id = ?
            WHERE j.id = ?
            """,
            (current_user_id(), job_id),
        ).fetchone()
    if not row:
        raise HTTPException(404, "job not found")
    item = dict(row)
    item["remote"] = bool(item.get("remote"))
    item["reasons"] = loads(item.pop("reasons_json", None), [])
    item.pop("raw_json", None)
    return item


@router.post("/match/score")
def match_score(
    limit: int = Query(default=40, le=100),
    use_llm: bool = Query(default=True),
) -> dict[str, Any]:
    profile = load_profile()
    if not profile.skills and not profile.preferences.titles and not profile.summary:
        raise HTTPException(400, "Fill profile (skills/titles/summary) before scoring")
    return score_unscored(profile, limit=limit, use_llm=use_llm)


@router.post("/applications")
def create_application(body: dict[str, Any]) -> dict[str, Any]:
    job_id = body.get("job_id")
    if not job_id:
        raise HTTPException(400, "job_id required")
    status = body.get("status", "queued")
    now = utcnow()
    with get_db() as conn:
        job = conn.execute("SELECT id FROM jobs WHERE id = ?", (job_id,)).fetchone()
        if not job:
            raise HTTPException(404, "job not found")
        cur = conn.execute(
            """
            INSERT INTO applications (user_id, job_id, status, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (current_user_id(), job_id, status, body.get("notes", ""), now, now),
        )
        app_id = cur.lastrowid
        row = conn.execute("SELECT * FROM applications WHERE id = ?", (app_id,)).fetchone()
    return dict(row)


@router.get("/applications")
def list_applications() -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT a.*, j.title, j.company, j.url, j.ats
            FROM applications a
            JOIN jobs j ON j.id = a.job_id
            WHERE a.user_id = ?
            ORDER BY a.updated_at DESC
            """,
            (current_user_id(),),
        ).fetchall()
    return [dict(r) for r in rows]


def _tailor_row(row: Any) -> dict[str, Any]:
    item = dict(row)
    item["original"] = loads(item.pop("original_json", None), {})
    item["tailored"] = loads(item.pop("tailored_json", None), {})
    item["diff"] = loads(item.pop("diff_json", None), [])
    item["honesty"] = loads(item.pop("honesty_json", None), {})
    item["decisions"] = loads(item.pop("decisions_json", None), [])
    item["style_snapshot"] = loads(item.pop("style_snapshot_json", None), {})
    item["cover_letter_needed"] = bool(item.get("cover_letter_needed", 1))
    item["cover_letter_rationale"] = item.get("cover_letter_rationale") or ""
    item["has_pdf"] = bool(item.get("pdf_path") and Path(item["pdf_path"]).exists())
    return item


@router.post("/jobs/{job_id}/tailor")
def create_tailor(
    job_id: int,
    mode: TailorMode = Query(default="honest"),
) -> dict[str, Any]:
    profile = load_profile()
    if not profile.summary and not profile.work_experience and not profile.skills:
        raise HTTPException(400, "Fill profile (or parse resume) before tailoring")
    with get_db() as conn:
        job = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    if not job:
        raise HTTPException(404, "job not found")
    try:
        result = tailor_for_job(profile, dict(job), mode=mode)
    except Exception as exc:
        raise HTTPException(502, f"Tailor failed: {exc}") from exc

    now = utcnow()
    status = "needs_review"
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO tailors (
              user_id, job_id, mode, status, original_json, tailored_json, cover_letter,
              cover_letter_needed, cover_letter_rationale, decisions_json, style_snapshot_json,
              diff_json, honesty_json, pdf_path, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, job_id) DO UPDATE SET
              mode = excluded.mode,
              status = excluded.status,
              original_json = excluded.original_json,
              tailored_json = excluded.tailored_json,
              cover_letter = excluded.cover_letter,
              cover_letter_needed = excluded.cover_letter_needed,
              cover_letter_rationale = excluded.cover_letter_rationale,
              decisions_json = excluded.decisions_json,
              style_snapshot_json = excluded.style_snapshot_json,
              diff_json = excluded.diff_json,
              honesty_json = excluded.honesty_json,
              pdf_path = excluded.pdf_path,
              updated_at = excluded.updated_at
            """,
            (
                current_user_id(),
                job_id,
                result["mode"],
                status,
                dumps(result["original"]),
                dumps(result["tailored"]),
                result["cover_letter"],
                1 if result.get("cover_letter_needed") else 0,
                result.get("cover_letter_rationale") or "",
                dumps(result.get("decisions") or []),
                dumps(result.get("style_snapshot") or {}),
                dumps(result["diff"]),
                dumps(result["honesty"]),
                result["pdf_path"],
                now,
                now,
            ),
        )
        # Also ensure an application row exists in tailored state
        user_id = current_user_id()
        existing = conn.execute(
            "SELECT id FROM applications WHERE job_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1",
            (job_id, user_id),
        ).fetchone()
        if existing:
            conn.execute(
                "UPDATE applications SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                ("tailored", now, existing["id"], user_id),
            )
        else:
            conn.execute(
                """
                INSERT INTO applications (user_id, job_id, status, notes, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (user_id, job_id, "tailored", "", now, now),
            )
        row = conn.execute(
            "SELECT * FROM tailors WHERE job_id = ? AND user_id = ?",
            (job_id, user_id),
        ).fetchone()
    out = _tailor_row(row)
    out["company"] = job["company"]
    out["title"] = job["title"]
    return out


class TailorUpdateBody(BaseModel):
    cover_letter: str | None = None
    rerender_pdf: bool = False


@router.put("/tailors/{job_id}")
def update_tailor(job_id: int, body: TailorUpdateBody) -> dict[str, Any]:
    """Save user edits to the tailored cover letter and/or re-render PDF with latest CV style."""
    now = utcnow()
    user_id = current_user_id()
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM tailors WHERE job_id = ? AND user_id = ?",
            (job_id, user_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "tailor not found")
        cover = row["cover_letter"] if body.cover_letter is None else body.cover_letter
        cover_needed = 1 if (cover or "").strip() else 0
        pdf_path_str = row["pdf_path"]
        tailored_json = row["tailored_json"]
        if body.rerender_pdf:
            master = load_profile()
            tailored = Profile.model_validate(loads(tailored_json))
            tailored = tailored.model_copy(
                update={"cv_style": master.cv_style, "personal": master.personal}
            )
            dest = tailor_pdf_path(job_id)
            render_resume_pdf(tailored, dest)
            pdf_path_str = str(dest)
            tailored_json = dumps(tailored.model_dump())
            record_trace(
                job_id=job_id,
                stage="pdf_render",
                provider="human",
                model=f"fpdf2/{master.cv_style.template}",
                status="ok",
                summary=f"Re-rendered PDF using {master.cv_style.template} template ({master.cv_style.font})",
                rationale="User requested PDF refresh with updated CV style.",
            )
        conn.execute(
            """
            UPDATE tailors
            SET cover_letter = ?, cover_letter_needed = ?, tailored_json = ?, pdf_path = ?, updated_at = ?
            WHERE job_id = ? AND user_id = ?
            """,
            (cover, cover_needed, tailored_json, pdf_path_str, now, job_id, user_id),
        )
        updated = conn.execute(
            """
            SELECT t.*, j.title, j.company, j.url, j.ats
            FROM tailors t JOIN jobs j ON j.id = t.job_id
            WHERE t.job_id = ? AND t.user_id = ?
            """,
            (job_id, user_id),
        ).fetchone()
    if body.cover_letter is not None:
        record_trace(
            job_id=job_id,
            stage="human_review",
            provider="human",
            status="ok",
            summary="Edited tailored cover letter manually",
            rationale=f"Cover letter length now {len((body.cover_letter or '').strip())} chars.",
        )
    return _tailor_row(updated)


@router.get("/tailors")
def list_tailors(status: str | None = None) -> list[dict[str, Any]]:
    clauses = ["t.user_id = ?"]
    params: list[Any] = [current_user_id()]
    if status:
        clauses.append("t.status = ?")
        params.append(status)
    where = " AND ".join(clauses)
    with get_db() as conn:
        rows = conn.execute(
            f"""
            SELECT t.*, j.title, j.company, j.url, j.ats
            FROM tailors t
            JOIN jobs j ON j.id = t.job_id
            WHERE {where}
            ORDER BY t.updated_at DESC
            """,
            params,
        ).fetchall()
    return [_tailor_row(r) for r in rows]


@router.get("/tailors/{job_id}")
def get_tailor(job_id: int) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT t.*, j.title, j.company, j.url, j.ats
            FROM tailors t
            JOIN jobs j ON j.id = t.job_id
            WHERE t.job_id = ? AND t.user_id = ?
            """,
            (job_id, current_user_id()),
        ).fetchone()
    if not row:
        raise HTTPException(404, "tailor not found")
    return _tailor_row(row)


@router.post("/tailors/{job_id}/approve")
def approve_tailor(job_id: int) -> dict[str, Any]:
    now = utcnow()
    user_id = current_user_id()
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM tailors WHERE job_id = ? AND user_id = ?",
            (job_id, user_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "tailor not found")
        conn.execute(
            "UPDATE tailors SET status = ?, updated_at = ? WHERE job_id = ? AND user_id = ?",
            ("approved", now, job_id, user_id),
        )
        app_row = conn.execute(
            "SELECT id FROM applications WHERE job_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1",
            (job_id, user_id),
        ).fetchone()
        if app_row:
            conn.execute(
                "UPDATE applications SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                ("ready_apply", now, app_row["id"], user_id),
            )
        row = conn.execute(
            """
            SELECT t.*, j.title, j.company, j.url, j.ats
            FROM tailors t JOIN jobs j ON j.id = t.job_id
            WHERE t.job_id = ? AND t.user_id = ?
            """,
            (job_id, user_id),
        ).fetchone()
    record_trace(
        job_id=job_id,
        stage="human_review",
        provider="human",
        status="ok",
        summary=f"Approved tailored resume for {row['company']} — {row['title']}",
        rationale="Human approved tailored CV & cover letter for application fill.",
    )
    return _tailor_row(row)


@router.post("/tailors/{job_id}/reject")
def reject_tailor(job_id: int) -> dict[str, Any]:
    now = utcnow()
    user_id = current_user_id()
    with get_db() as conn:
        row = conn.execute(
            "SELECT id FROM tailors WHERE job_id = ? AND user_id = ?",
            (job_id, user_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "tailor not found")
        conn.execute(
            "UPDATE tailors SET status = ?, updated_at = ? WHERE job_id = ? AND user_id = ?",
            ("rejected", now, job_id, user_id),
        )
        row = conn.execute(
            """
            SELECT t.*, j.title, j.company, j.url, j.ats
            FROM tailors t JOIN jobs j ON j.id = t.job_id
            WHERE t.job_id = ? AND t.user_id = ?
            """,
            (job_id, user_id),
        ).fetchone()
    record_trace(
        job_id=job_id,
        stage="human_review",
        provider="human",
        status="flagged",
        summary=f"Rejected tailored resume for {row['company']} — {row['title']}",
        rationale="Human rejected tailored draft.",
    )
    return _tailor_row(row)


@router.get("/tailors/{job_id}/pdf")
def download_tailor_pdf(job_id: int) -> FileResponse:
    with get_db() as conn:
        row = conn.execute(
            "SELECT pdf_path, tailored_json FROM tailors WHERE job_id = ? AND user_id = ?",
            (job_id, current_user_id()),
        ).fetchone()
    if not row or not row["pdf_path"]:
        raise HTTPException(404, "pdf not found")
    path = contained_file(Path(row["pdf_path"]), user_root())
    if path is None:
        raise HTTPException(404, "pdf not found")
    if not path.exists():
        tailored = Profile.model_validate(loads(row["tailored_json"]))
        render_resume_pdf(tailored, path)
    return FileResponse(
        path,
        media_type="application/pdf",
        filename=f"zapply-job-{job_id}.pdf",
    )


def _apply_row(row: Any) -> dict[str, Any]:
    item = dict(row)
    item["filled"] = loads(item.pop("filled_json", None), [])
    item["missing"] = loads(item.pop("missing_json", None), [])
    return item


def _require_ready_profile(profile: Profile) -> None:
    readiness = check_readiness(profile)
    if not readiness["ready"]:
        raise HTTPException(400, f"Complete profile first: missing {', '.join(readiness['blocking'])}")


@router.post("/jobs/{job_id}/fill")
async def fill_job(job_id: int, headless: bool = Query(default=True)) -> dict[str, Any]:
    profile = load_profile()
    _require_ready_profile(profile)
    try:
        return await fill_application(job_id, seed_answer_bank(profile), headless=headless)
    except ApplyBlocked as exc:
        raise HTTPException(409, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(502, f"Fill failed: {exc}") from exc


@router.post("/jobs/{job_id}/prep")
async def prep_job(
    job_id: int,
    mode: TailorMode = Query(default="honest"),
    headless: bool = Query(default=True),
) -> dict[str, Any]:
    """One-shot automation: tailor (if possible) then fill. Still never submits."""
    profile = load_profile()
    _require_ready_profile(profile)
    tailor_result: dict[str, Any] | None = None
    if profile.summary or profile.work_experience or profile.skills:
        try:
            tailor_result = create_tailor(job_id, mode=mode)
            approve_tailor(job_id)
        except HTTPException:
            raise
        except Exception as exc:
            # Tailor is best-effort; fill can still run with the master resume.
            tailor_result = {"error": str(exc)[:200]}
    try:
        apply_result = await fill_application(job_id, seed_answer_bank(profile), headless=headless)
    except ApplyBlocked as exc:
        raise HTTPException(409, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(502, f"Prep failed: {exc}") from exc
    return {"tailor": tailor_result, "apply": apply_result}


@router.get("/applies")
def list_applies() -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT a.*, j.title, j.company, j.ats, j.url
            FROM applies a JOIN jobs j ON j.id = a.job_id
            WHERE a.user_id = ?
            ORDER BY a.updated_at DESC
            """,
            (current_user_id(),),
        ).fetchall()
    return [_apply_row(r) for r in rows]


@router.get("/applies/{job_id}")
def get_apply(job_id: int) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT a.*, j.title, j.company, j.ats, j.url
            FROM applies a JOIN jobs j ON j.id = a.job_id
            WHERE a.job_id = ? AND a.user_id = ?
            """,
            (job_id, current_user_id()),
        ).fetchone()
    if not row:
        raise HTTPException(404, "apply session not found")
    return _apply_row(row)


@router.post("/applies/{job_id}/answers")
async def post_apply_answers(job_id: int, body: dict[str, Any]) -> dict[str, Any]:
    answers = body.get("answers") or {}
    if not isinstance(answers, dict) or not answers:
        raise HTTPException(400, "answers object required")
    updated = answer_missing({str(k): str(v) for k, v in answers.items()}, load_profile())
    save_profile(updated)
    # Refill: the answer bank is the only input the next fill reads.
    try:
        return await fill_application(job_id, updated, headless=bool(body.get("headless", True)))
    except ApplyBlocked as exc:
        raise HTTPException(409, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(502, f"Refill failed: {exc}") from exc


@router.post("/applies/{job_id}/submit")
async def submit_job(job_id: int, body: dict[str, Any]) -> dict[str, Any]:
    code = str(body.get("approval_code") or "")
    if not code:
        raise HTTPException(400, "approval_code required")
    try:
        return await submit_application(
            job_id,
            load_profile(),
            approval_code=code,
            headless=bool(body.get("headless", True)),
        )
    except ApplyBlocked as exc:
        raise HTTPException(409, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(502, f"Submit failed: {exc}") from exc


@router.post("/applies/{job_id}/resolve")
def resolve_apply(job_id: int, body: dict[str, Any]) -> dict[str, Any]:
    """Human verdict on an 'unconfirmed' or interrupted submission."""
    if not isinstance(body.get("submitted"), bool):
        raise HTTPException(400, "submitted (boolean) required")
    try:
        result = resolve_unconfirmed(job_id, was_submitted=body["submitted"])
    except ApplyBlocked as exc:
        raise HTTPException(409, str(exc)) from exc
    return result or {"job_id": job_id, "status": "discarded"}


@router.get("/applies/{job_id}/screenshot")
def apply_screenshot(job_id: int) -> FileResponse:
    with get_db() as conn:
        row = conn.execute(
            "SELECT screenshot_path FROM applies WHERE job_id = ? AND user_id = ?",
            (job_id, current_user_id()),
        ).fetchone()
    if not row or not row["screenshot_path"]:
        raise HTTPException(404, "screenshot not found")
    path = contained_file(Path(row["screenshot_path"]), user_root())
    if path is None or not path.is_file():
        raise HTTPException(404, "screenshot file missing")
    return FileResponse(path, media_type="image/png", filename=f"apply-{job_id}.png")



class BatchRequest(BaseModel):
    kind: Literal["fill", "submit"]
    job_ids: list[int] = Field(min_length=1)
    # job_id -> approval_code from the reviewed fill session; required for submit.
    approvals: dict[int, str] = Field(default_factory=dict)
    headless: bool = True


def _batch_runner(request: Request) -> BatchRunner:
    registry: BatchRegistry = request.app.state.batch_registry
    return registry.for_user(current_user_id())


@router.get("/batches/candidates")
def batch_candidates(
    min_score: int = Query(default=60, ge=0, le=100),
    limit: int = Query(default=25, ge=1, le=200),
) -> list[dict[str, Any]]:
    """Scored, supported-ATS jobs that have no apply session yet."""
    placeholders = ",".join("?" for _ in SUPPORTED_ATS)
    with get_db() as conn:
        rows = conn.execute(
            f"""
            SELECT j.id, j.company, j.title, j.ats, j.location, m.score
            FROM jobs j
            JOIN matches m ON m.job_id = j.id AND m.user_id = ?
            LEFT JOIN applies a ON a.job_id = j.id AND a.user_id = ?
            WHERE m.score >= ? AND a.id IS NULL AND j.ats IN ({placeholders})
            ORDER BY m.score DESC, j.id
            LIMIT ?
            """,
            (current_user_id(), current_user_id(), min_score, *SUPPORTED_ATS, limit),
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/batches")
async def start_batch(body: BatchRequest, request: Request) -> dict[str, Any]:
    settings = get_settings()
    job_ids = list(dict.fromkeys(body.job_ids))
    if len(job_ids) > settings.batch_max_jobs:
        raise HTTPException(400, f"at most {settings.batch_max_jobs} jobs per batch")
    if body.kind == "submit":
        absent = [j for j in job_ids if not body.approvals.get(j)]
        if absent:
            raise HTTPException(400, f"approval_code required for jobs: {absent}")
    else:
        _require_ready_profile(load_profile())

    user_id = current_user_id()

    async def work(job_id: int) -> tuple[str, str | None]:
        # The batch task outlives this request, so re-bind the owner explicitly.
        with user_scope(user_id):
            try:
                if body.kind == "fill":
                    row = await fill_application(
                        job_id, seed_answer_bank(load_profile()), headless=body.headless
                    )
                    return row["status"], row.get("error") or f"{len(row['missing'])} missing"
                row = await submit_application(
                    job_id,
                    seed_answer_bank(load_profile()),
                    approval_code=body.approvals[job_id],
                    headless=body.headless,
                )
                return row["status"], row.get("error")
            except ApplyBlocked as exc:
                return "skipped", str(exc)

    try:
        batch = _batch_runner(request).start(body.kind, job_ids, work)
    except BatchBusy as exc:
        raise HTTPException(409, str(exc)) from exc
    return batch.snapshot()


@router.get("/batches/current")
def current_batch(request: Request) -> dict[str, Any]:
    batch = _batch_runner(request).current
    return batch.snapshot() if batch else {"state": "idle"}


@router.post("/batches/current/cancel")
async def cancel_batch(request: Request) -> dict[str, Any]:
    runner = _batch_runner(request)
    await runner.cancel()
    return runner.current.snapshot() if runner.current else {"state": "idle"}
