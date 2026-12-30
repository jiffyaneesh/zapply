from __future__ import annotations

import secrets
from pathlib import Path
from typing import Any

from app.apply.filler import run_fill, run_submit
from app.auth.context import current_user_id
from app.config import get_settings
from app.db import dumps, get_db, loads, utcnow
from app.profile.schema import Profile
from app.tailor.pdf import render_resume_pdf
from app.trace import record_trace


def _artifact_dir(job_id: int) -> Path:
    from app.auth.paths import apply_dir

    return apply_dir(job_id)


def _load_job(job_id: int) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    if not row:
        raise ValueError("job not found")
    return dict(row)


def _load_materials(job_id: int, profile: Profile) -> tuple[Profile, str, Path]:
    """Prefer approved/latest tailored resume + cover letter; else master profile PDF."""
    cover = ""
    use_profile = profile
    with get_db() as conn:
        tailor = conn.execute(
            "SELECT * FROM tailors WHERE job_id = ? AND user_id = ? ORDER BY updated_at DESC LIMIT 1",
            (job_id, current_user_id()),
        ).fetchone()
    pdf_path = _artifact_dir(job_id) / "resume.pdf"
    if tailor:
        tailored = Profile.model_validate(loads(tailor["tailored_json"]))
        # Contact facts and answers always come from the live master profile; the tailor snapshot
        # only supplies resume content. Otherwise answers saved after tailoring would never apply.
        use_profile = tailored.model_copy(
            update={"personal": profile.personal, "answer_bank": profile.answer_bank}
        )
        cover = tailor["cover_letter"] or ""
        if tailor["pdf_path"] and Path(tailor["pdf_path"]).exists():
            pdf_path = Path(tailor["pdf_path"])
        else:
            render_resume_pdf(use_profile, pdf_path)
    else:
        render_resume_pdf(use_profile, pdf_path)
    return use_profile, cover, pdf_path


def _save_apply(job_id: int, result: dict[str, Any]) -> dict[str, Any]:
    now = utcnow()
    user_id = current_user_id()
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO applies (
              user_id, job_id, status, filled_json, missing_json, screenshot_path,
              approval_code, error, apply_url, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, job_id) DO UPDATE SET
              status = excluded.status,
              filled_json = excluded.filled_json,
              missing_json = excluded.missing_json,
              screenshot_path = excluded.screenshot_path,
              approval_code = excluded.approval_code,
              error = excluded.error,
              apply_url = excluded.apply_url,
              updated_at = excluded.updated_at
            """,
            (
                user_id,
                job_id,
                result["status"],
                dumps(result.get("filled") or []),
                dumps(result.get("missing") or []),
                result.get("screenshot_path"),
                result.get("approval_code"),
                result.get("error"),
                result.get("apply_url"),
                now,
                now,
            ),
        )
        app_row = conn.execute(
            "SELECT id FROM applications WHERE job_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1",
            (job_id, user_id),
        ).fetchone()
        if app_row:
            conn.execute(
                "UPDATE applications SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                (result["status"], now, app_row["id"], user_id),
            )
        else:
            conn.execute(
                """
                INSERT INTO applications (user_id, job_id, status, notes, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (user_id, job_id, result["status"], "", now, now),
            )
        row = conn.execute(
            """
            SELECT a.*, j.title, j.company, j.ats, j.url
            FROM applies a JOIN jobs j ON j.id = a.job_id
            WHERE a.job_id = ? AND a.user_id = ?
            """,
            (job_id, user_id),
        ).fetchone()
    return _serialize(row)


def _serialize(row: Any) -> dict[str, Any]:
    item = dict(row)
    item["filled"] = loads(item.pop("filled_json", None), [])
    item["missing"] = loads(item.pop("missing_json", None), [])
    return item


class ApplyBlocked(ValueError):
    """The requested apply action is refused by a safety rule (not a malfunction)."""


# submitting = process died between the click and the verdict; the employer may have the application.
NON_RETRYABLE = {"submitted", "unconfirmed", "submitting"}


def submitted_today(conn: Any) -> int:
    today = utcnow()[:10]
    row = conn.execute(
        """
        SELECT COUNT(*) AS n FROM applies
        WHERE user_id = ? AND status = 'submitted' AND substr(updated_at, 1, 10) = ?
        """,
        (current_user_id(), today),
    ).fetchone()
    return int(row["n"])


async def fill_application(job_id: int, profile: Profile, *, headless: bool = True) -> dict[str, Any]:
    job = _load_job(job_id)
    with get_db() as conn:
        existing = conn.execute(
            "SELECT status FROM applies WHERE job_id = ? AND user_id = ?",
            (job_id, current_user_id()),
        ).fetchone()
    if existing and existing["status"] in NON_RETRYABLE:
        # A refill would reset the row and re-arm submit: a duplicate application to the employer.
        raise ApplyBlocked(f"already {existing['status']}; verify on the employer site instead of refilling")
    apply_url = job.get("apply_url") or job.get("url")
    if not apply_url:
        raise ValueError("job has no apply url")
    use_profile, cover, pdf = _load_materials(job_id, profile)
    result = await run_fill(
        apply_url,
        profile=use_profile,
        cover_letter=cover,
        resume_pdf=pdf,
        artifact_dir=_artifact_dir(job_id),
        job=job,
        headless=headless,
    )
    filled_fields = result.get("filled") or []
    missing_fields = result.get("missing") or []
    draft_count = sum(1 for m in missing_fields if m.get("source") == "ai_draft")
    record_trace(
        job_id=job_id,
        stage="fill",
        provider="rule",
        model="playwright_ats",
        status="error" if result["status"] == "failed" else "ok",
        summary=(
            f"Filled {len(filled_fields)} field(s), {len(missing_fields)} missing "
            f"({draft_count} AI draft(s)) -> {result['status']}"
        ),
        rationale=(
            result.get("error")
            or (
                "All required fields resolved; approval code minted for human-gated submit."
                if result["status"] == "ready_submit"
                else "Paused before submit so human can answer or verify remaining fields."
            )
        ),
        details={
            "status": result["status"],
            "filled_summary": [
                {"label": f.get("label") or f.get("name"), "source": f.get("source")}
                for f in filled_fields[:20]
            ],
            "missing_labels": [m.get("label") or m.get("name") for m in missing_fields[:12]],
            "used_tailored_resume": pdf.name != "resume.pdf",
            "included_cover_letter": bool(cover.strip()),
        },
    )
    return _save_apply(job_id, result)


async def submit_application(
    job_id: int,
    profile: Profile,
    *,
    approval_code: str,
    headless: bool = True,
) -> dict[str, Any]:
    settings = get_settings()
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM applies WHERE job_id = ? AND user_id = ?",
            (job_id, current_user_id()),
        ).fetchone()
        sent_today = submitted_today(conn)
    if not row:
        raise ApplyBlocked("fill the application first")
    if row["status"] != "ready_submit":
        raise ApplyBlocked(f"status is {row['status']}; only ready_submit can be submitted")
    if not row["approval_code"] or not secrets.compare_digest(row["approval_code"], approval_code):
        raise ApplyBlocked("invalid approval_code")
    if loads(row["missing_json"], []):
        raise ApplyBlocked("missing required fields remain")
    if sent_today >= settings.max_submits_per_day:
        raise ApplyBlocked(f"daily submit cap reached ({settings.max_submits_per_day})")

    job = _load_job(job_id)
    apply_url = row["apply_url"] or job.get("apply_url") or job.get("url")
    use_profile, cover, pdf = _load_materials(job_id, profile)
    # Spend the code before the click: if the process dies mid-submit, a retry cannot double-apply.
    _consume_approval_code(job_id)
    result = await run_submit(
        apply_url,
        profile=use_profile,
        cover_letter=cover,
        resume_pdf=pdf,
        artifact_dir=_artifact_dir(job_id),
        headless=headless,
    )
    saved = {
        "status": result["status"],
        "filled": loads(row["filled_json"], []),
        "missing": [],
        "screenshot_path": result.get("screenshot_path"),
        "approval_code": None,
        "error": result.get("error"),
        "apply_url": apply_url,
    }
    record_trace(
        job_id=job_id,
        stage="submit",
        provider="rule",
        model="human_gated_submit",
        status="ok" if result["status"] == "submitted" else "flagged" if result["status"] == "unconfirmed" else "error",
        summary=f"Submit attempt -> {result['status']}",
        rationale=result.get("error") or "Employer confirmation detected after human-approved click.",
        details={"final_url": result.get("final_url"), "status": result["status"]},
    )
    return _save_apply(job_id, saved)


def _consume_approval_code(job_id: int) -> None:
    with get_db() as conn:
        conn.execute(
            """
            UPDATE applies
            SET approval_code = NULL, status = 'submitting', updated_at = ?
            WHERE job_id = ? AND user_id = ?
            """,
            (utcnow(), job_id, current_user_id()),
        )


def resolve_unconfirmed(job_id: int, *, was_submitted: bool) -> dict[str, Any] | None:
    """Human verified on the employer site whether an unconfirmed/interrupted submission landed.

    was_submitted=True records it as submitted; False deletes the session so a fresh fill is allowed.
    """
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM applies WHERE job_id = ? AND user_id = ?",
            (job_id, current_user_id()),
        ).fetchone()
        if not row:
            raise ApplyBlocked("no apply session for this job")
        if row["status"] not in {"unconfirmed", "submitting"}:
            raise ApplyBlocked(f"status is {row['status']}; only unconfirmed or interrupted sessions can be resolved")
        if not was_submitted:
            conn.execute(
                "DELETE FROM applies WHERE job_id = ? AND user_id = ?",
                (job_id, current_user_id()),
            )
            return None
    return _save_apply(
        job_id,
        {
            "status": "submitted",
            "filled": loads(row["filled_json"], []),
            "missing": [],
            "screenshot_path": row["screenshot_path"],
            "approval_code": None,
            "error": None,
            "apply_url": row["apply_url"],
        },
    )


def answer_missing(answers: dict[str, str], profile: Profile) -> Profile:
    """Merge answers into profile.answer_bank keyed by lowercase label/name.

    Callers must refill afterwards: the bank is the only input the next fill reads.
    """
    bank = dict(profile.answer_bank)
    for key, value in answers.items():
        if key.strip() and value is not None:
            bank[key.strip().lower()] = str(value)
    return profile.model_copy(update={"answer_bank": bank})
