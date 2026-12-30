from __future__ import annotations

import json
from typing import Any

from app.db import dumps, get_db, utcnow
from app.llm.router import get_llm
from app.profile.schema import Profile
from app.trace import record_trace


def hard_filter(job: dict[str, Any], profile: Profile) -> tuple[bool, list[str]]:
    prefs = profile.preferences
    reasons: list[str] = []
    title = (job.get("title") or "").lower()
    location = (job.get("location") or "").lower()
    desc = (job.get("description") or "").lower()
    blob = f"{title}\n{location}\n{desc}"

    for excl in prefs.keywords_exclude:
        if excl and excl.lower() in blob:
            return False, [f"excluded keyword: {excl}"]

    if prefs.titles:
        if not any(t.lower() in title for t in prefs.titles):
            # soft: keep for LLM if any keyword_include hits
            if not any(k.lower() in blob for k in prefs.keywords_include):
                reasons.append("title not in preferred titles")

    if not prefs.remote_ok and job.get("remote"):
        # allow hybrid/onsite preference later; for now only drop if user forbids remote-only? skip
        pass

    if prefs.locations and not job.get("remote"):
        if not any(loc.lower() in location for loc in prefs.locations):
            reasons.append("location mismatch")

    if prefs.needs_sponsorship is False and "must be authorized" in desc and "sponsorship" in desc:
        # weak heuristic — LLM will refine
        pass

    # Drop only on hard exclude; location/title soft failures still score
    return True, reasons


def heuristic_score(job: dict[str, Any], profile: Profile) -> dict[str, Any]:
    title = (job.get("title") or "").lower()
    desc = (job.get("description") or "").lower()
    skills = [s.lower() for s in profile.skills]
    prefs = profile.preferences

    score = 40
    reasons: list[str] = []

    title_hits = [t for t in prefs.titles if t.lower() in title]
    if title_hits:
        score += 25
        reasons.append(f"title match: {', '.join(title_hits)}")

    skill_hits = [s for s in skills if s and s in desc][:8]
    score += min(20, len(skill_hits) * 3)
    if skill_hits:
        reasons.append(f"skills: {', '.join(skill_hits[:5])}")

    include_hits = [k for k in prefs.keywords_include if k.lower() in f"{title} {desc}"]
    score += min(10, len(include_hits) * 3)
    if include_hits:
        reasons.append(f"keywords: {', '.join(include_hits[:5])}")

    if job.get("remote") and prefs.remote_ok:
        score += 5
        reasons.append("remote ok")

    score = max(0, min(100, score))
    if score >= 75:
        verdict = "strong"
    elif score >= prefs.min_match_score:
        verdict = "possible"
    else:
        verdict = "skip"

    if not reasons:
        reasons = ["heuristic baseline"]

    return {"score": score, "verdict": verdict, "reasons": reasons, "engine": "heuristic"}


def score_job(job: dict[str, Any], profile: Profile, *, use_llm: bool = True) -> dict[str, Any]:
    job_id = int(job["id"]) if job.get("id") is not None else None
    ok, soft = hard_filter(job, profile)
    if not ok:
        record_trace(
            job_id=job_id,
            stage="score",
            provider="rule",
            model="hard_filter",
            status="ok",
            summary=f"Scored 0 (skip) via hard filter for {job.get('company') or 'role'}",
            rationale="; ".join(soft),
            details={"score": 0, "verdict": "skip", "reasons": soft},
        )
        return {"score": 0, "verdict": "skip", "reasons": soft, "engine": "hard_filter"}

    if not use_llm:
        result = heuristic_score(job, profile)
        if soft:
            result["reasons"] = soft + result["reasons"]
        record_trace(
            job_id=job_id,
            stage="score",
            provider="heuristic",
            model="rule_score",
            status="ok",
            summary=f"Scored {result['score']}% ({result['verdict']}) via heuristic",
            rationale="; ".join(result["reasons"]),
            details=result,
        )
        return result

    llm = get_llm()
    if not (llm.has_groq or llm.has_gemini):
        result = heuristic_score(job, profile)
        if soft:
            result["reasons"] = soft + result["reasons"]
        record_trace(
            job_id=job_id,
            stage="score",
            provider="heuristic",
            model="rule_score",
            status="fallback",
            summary=f"Scored {result['score']}% ({result['verdict']}) via heuristic (no LLM keys)",
            rationale="; ".join(result["reasons"]),
            details=result,
        )
        return result

    system = (
        "You score job fit for a candidate. Return JSON with keys: "
        "score (0-100 int), verdict (strong|possible|skip), reasons (string array, max 5). "
        "Be strict: invent nothing. Prefer skip when required skills clearly missing."
    )
    user = {
        "candidate": {
            "headline": profile.headline,
            "summary": profile.summary[:800],
            "skills": profile.skills[:40],
            "titles_wanted": profile.preferences.titles,
            "locations": profile.preferences.locations,
            "remote_ok": profile.preferences.remote_ok,
            "needs_sponsorship": profile.preferences.needs_sponsorship,
            "recent_roles": [
                {"title": w.title, "company": w.company}
                for w in profile.work_experience[:4]
            ],
        },
        "job": {
            "title": job.get("title"),
            "company": job.get("company"),
            "location": job.get("location"),
            "remote": bool(job.get("remote")),
            "description": (job.get("description") or "")[:4000],
        },
    }

    try:
        data, meta = llm.complete_json_traced(system, json.dumps(user), smart=False)
        score = int(data.get("score", 0))
        score = max(0, min(100, score))
        verdict = str(data.get("verdict", "skip")).lower()
        if verdict not in {"strong", "possible", "skip"}:
            verdict = "strong" if score >= 75 else "possible" if score >= profile.preferences.min_match_score else "skip"
        reasons = data.get("reasons") or []
        if not isinstance(reasons, list):
            reasons = [str(reasons)]
        reasons = [str(r) for r in reasons][:5]
        if soft:
            reasons = soft + reasons
        record_trace(
            job_id=job_id,
            stage="score",
            provider=meta.provider,
            model=meta.model,
            latency_ms=meta.latency_ms,
            status="fallback" if meta.fallback_from else "ok",
            summary=f"Scored {score}% ({verdict}) for {job.get('company') or 'role'} — {job.get('title') or ''}".strip(),
            rationale="; ".join(reasons),
            details={"score": score, "verdict": verdict, "reasons": reasons, "fallback_from": meta.fallback_from},
        )
        return {"score": score, "verdict": verdict, "reasons": reasons, "engine": meta.provider}
    except Exception as exc:
        result = heuristic_score(job, profile)
        result["reasons"] = [f"llm fallback: {exc}", *result["reasons"]]
        record_trace(
            job_id=job_id,
            stage="score",
            provider="heuristic",
            model="rule_score",
            status="fallback",
            summary=f"Scored {result['score']}% ({result['verdict']}) after LLM error",
            rationale=f"LLM error: {type(exc).__name__}: {str(exc)[:160]}",
            details=result,
        )
        return result


def save_match(job_id: int, result: dict[str, Any]) -> None:
    from app.auth.context import current_user_id

    user_id = current_user_id()
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO matches (user_id, job_id, score, verdict, reasons_json, scored_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id, job_id) DO UPDATE SET
              score = excluded.score,
              verdict = excluded.verdict,
              reasons_json = excluded.reasons_json,
              scored_at = excluded.scored_at
            """,
            (user_id, job_id, result["score"], result["verdict"], dumps(result["reasons"]), utcnow()),
        )


def score_unscored(profile: Profile, *, limit: int = 50, use_llm: bool = True) -> dict[str, Any]:
    from app.auth.context import current_user_id

    user_id = current_user_id()
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT j.* FROM jobs j
            LEFT JOIN matches m ON m.job_id = j.id AND m.user_id = ?
            WHERE m.id IS NULL
            ORDER BY j.updated_at DESC
            LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()

    scored = 0
    results = []
    for row in rows:
        job = dict(row)
        result = score_job(job, profile, use_llm=use_llm)
        save_match(int(job["id"]), result)
        scored += 1
        results.append({"job_id": job["id"], "title": job["title"], "company": job["company"], **result})

    return {"scored": scored, "results": results}
