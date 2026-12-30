"""AI & automation decision trace ledger.

Importers: app/tailor/engine.py, app/match/scorer.py, app/apply/drafting.py,
app/apply/runner.py, app/api/routes.py.
Persists structured AI decision records in SQLite `ai_traces` with secret redaction.
"""

from __future__ import annotations

import logging
import re
from typing import Any

from app.auth.context import current_user_id, optional_user_id
from app.db import dumps, get_db, loads, utcnow

logger = logging.getLogger(__name__)

_SECRET_RE = re.compile(
    r"(gsk_[A-Za-z0-9_-]{8,}|AIza[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{12,}|Bearer\s+[A-Za-z0-9._-]{12,})",
    re.IGNORECASE,
)


def redact_text(value: str) -> str:
    if not value:
        return ""
    return _SECRET_RE.sub("[REDACTED]", value)


def _redact_obj(obj: Any) -> Any:
    if isinstance(obj, str):
        return redact_text(obj)
    if isinstance(obj, list):
        return [_redact_obj(x) for x in obj[:50]]
    if isinstance(obj, dict):
        out: dict[str, Any] = {}
        for k, v in obj.items():
            low = str(k).lower()
            if any(tok in low for tok in ("api_key", "secret", "token", "password")):
                out[str(k)] = "[REDACTED]"
            else:
                out[str(k)] = _redact_obj(v)
        return out
    return obj


def record_trace(
    *,
    stage: str,
    provider: str,
    summary: str,
    rationale: str = "",
    model: str = "",
    latency_ms: int = 0,
    status: str = "ok",
    details: dict[str, Any] | None = None,
    job_id: int | None = None,
) -> dict[str, Any]:
    """Persist one trace entry. Best-effort on DB errors so tracing never crashes a workflow."""
    now = utcnow()
    safe_summary = redact_text(summary)[:400]
    safe_rationale = redact_text(rationale)[:1200]
    safe_details = _redact_obj(details or {})
    try:
        with get_db() as conn:
            cur = conn.execute(
                """
                INSERT INTO ai_traces (
                  user_id, created_at, job_id, stage, provider, model, latency_ms,
                  status, summary, rationale, details_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    optional_user_id(),
                    now,
                    job_id,
                    stage,
                    provider,
                    model or "",
                    max(0, int(latency_ms)),
                    status,
                    safe_summary,
                    safe_rationale,
                    dumps(safe_details),
                ),
            )
            trace_id = int(cur.lastrowid)
        return {
            "id": trace_id,
            "created_at": now,
            "job_id": job_id,
            "stage": stage,
            "provider": provider,
            "model": model or "",
            "latency_ms": max(0, int(latency_ms)),
            "status": status,
            "summary": safe_summary,
            "rationale": safe_rationale,
            "details": safe_details,
        }
    except Exception as exc:
        logger.warning("trace_write_failed stage=%s error=%s", stage, type(exc).__name__)
        return {
            "id": 0,
            "created_at": now,
            "job_id": job_id,
            "stage": stage,
            "provider": provider,
            "model": model or "",
            "latency_ms": max(0, int(latency_ms)),
            "status": status,
            "summary": safe_summary,
            "rationale": safe_rationale,
            "details": safe_details,
        }


def list_traces(
    *,
    job_id: int | None = None,
    stage: str | None = None,
    limit: int = 60,
) -> list[dict[str, Any]]:
    clauses = ["1=1"]
    params: list[Any] = []
    clauses.append("t.user_id = ?")
    params.append(current_user_id())
    if job_id is not None:
        clauses.append("t.job_id = ?")
        params.append(job_id)
    if stage:
        clauses.append("t.stage = ?")
        params.append(stage)
    where = " AND ".join(clauses)
    params.append(max(1, min(200, int(limit))))
    with get_db() as conn:
        rows = conn.execute(
            f"""
            SELECT t.*, j.company, j.title AS job_title
            FROM ai_traces t
            LEFT JOIN jobs j ON j.id = t.job_id
            WHERE {where}
            ORDER BY t.id DESC
            LIMIT ?
            """,
            params,
        ).fetchall()
    items: list[dict[str, Any]] = []
    for r in rows:
        item = dict(r)
        item["details"] = loads(item.pop("details_json", None), {})
        items.append(item)
    return items
