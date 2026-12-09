from __future__ import annotations

import json
import re
from typing import Any, Literal

from app.llm.router import LLMCallResult, get_llm
from app.profile.schema import Profile
from app.tailor.diff import resume_diff
from app.tailor.honesty import honesty_check
from app.tailor.pdf import render_resume_pdf, tailor_pdf_path
from app.trace import record_trace

Mode = Literal["off", "honest", "aggressive"]

_COVER_LETTER_CUES = re.compile(
    r"cover\s+letter|letter\s+of\s+(interest|motivation)|tell\s+us\s+why|writing\s+sample|mission-driven|why\s+do\s+you\s+want\s+to\s+work",
    re.I,
)


def parse_resume_text(text: str) -> Profile:
    """Extract structured profile from pasted resume text via Gemini (Groq fallback)."""
    llm = get_llm()
    system = (
        "Extract a resume into JSON matching this schema keys: "
        "personal{first_name,last_name,email,phone,city,state,country,linkedin_url,github_url,website,address,zip_code}, "
        "headline, summary, skills[], "
        "work_experience[{company,title,start_date,end_date,location,bullets[]}], "
        "education[{school,degree,field,start_date,end_date}]. "
        "Do not invent employers, schools, dates, or metrics. Use empty string/[] when unknown."
    )
    data, meta = llm.complete_json_traced(system, text[:20000], smart=True)
    profile = Profile.model_validate(
        {
            "personal": data.get("personal") or {},
            "headline": data.get("headline") or "",
            "summary": data.get("summary") or "",
            "skills": data.get("skills") or [],
            "work_experience": data.get("work_experience") or [],
            "education": data.get("education") or [],
            "raw_resume_text": text,
        }
    )
    record_trace(
        stage="parse_resume",
        provider=meta.provider,
        model=meta.model,
        latency_ms=meta.latency_ms,
        status="fallback" if meta.fallback_from else "ok",
        summary=(
            f"Parsed resume into {len(profile.work_experience)} role(s), "
            f"{len(profile.education)} school(s), {len(profile.skills)} skill(s)"
        ),
        rationale=(
            f"Fallback from {meta.fallback_from}: {meta.fallback_error}"
            if meta.fallback_from
            else "Structured extraction from pasted resume text."
        ),
        details={
            "roles": len(profile.work_experience),
            "education": len(profile.education),
            "skills": len(profile.skills),
            "fallback_from": meta.fallback_from,
        },
    )
    return profile


def _decide_heuristic_cover_letter(profile: Profile, job: dict[str, Any]) -> tuple[bool, str, str]:
    ws = profile.writing_style
    title = job.get("title") or "this role"
    company = job.get("company") or "your team"
    desc = job.get("description") or ""

    if ws.cover_letter_policy == "never":
        return False, "Skipped: user writing style policy is set to 'never'.", ""

    if ws.cover_letter_policy == "auto":
        cue = _COVER_LETTER_CUES.search(desc)
        if not cue:
            return (
                False,
                "Skipped (auto policy): job description does not request a cover letter or narrative statement.",
                "",
            )
        rationale = f"Written (auto policy): JD mentions '{cue.group(0)}'."
    else:
        rationale = "Written: user writing style policy is set to 'always'."

    skills_str = ", ".join(profile.skills[:5]) or "software engineering"
    themes = f" I care deeply about {', '.join(ws.themes[:3])}." if ws.themes else ""
    cover = (
        f"I am applying for the {title} role at {company}. "
        f"My background in {skills_str} directly maps to what your team is building.{themes}"
    )
    return True, rationale, cover


def _heuristic_tailor(
    profile: Profile, job: dict[str, Any], mode: Mode
) -> tuple[Profile, str, bool, str, list[dict[str, str]]]:
    tailored = profile.model_copy(deep=True)
    title = job.get("title") or ""
    company = job.get("company") or ""
    desc = (job.get("description") or "").lower()
    decisions: list[dict[str, str]] = []

    hits = [s for s in tailored.skills if s.lower() in desc]
    rest = [s for s in tailored.skills if s not in hits]
    if hits and hits + rest != tailored.skills:
        tailored.skills = hits + rest
        decisions.append(
            {
                "target": "skills",
                "action": "reordered",
                "reason": f"Promoted JD-matched skills to the top: {', '.join(hits[:6])}.",
            }
        )

    max_b = max(1, profile.cv_style.max_bullets_per_role)
    for i, role in enumerate(tailored.work_experience):
        if len(role.bullets) > max_b:
            trimmed = len(role.bullets) - max_b
            role.bullets = role.bullets[:max_b]
            decisions.append(
                {
                    "target": f"work[{i}]",
                    "action": "trimmed",
                    "reason": f"Capped bullets at {max_b} per CV style (removed {trimmed} trailing bullet(s)).",
                }
            )

    if mode != "off" and tailored.summary:
        tailored.summary = f"{tailored.summary.rstrip()} Seeking impact as {title} at {company}."
        decisions.append(
            {
                "target": "summary",
                "action": "aligned",
                "reason": f"Added targeted role focus for {title} at {company} (heuristic fallback).",
            }
        )

    needed, cl_rationale, cover = _decide_heuristic_cover_letter(tailored, job)
    decisions.append(
        {
            "target": "cover_letter",
            "action": "written" if needed else "skipped",
            "reason": cl_rationale,
        }
    )
    return tailored, cover, needed, cl_rationale, decisions


def _normalize_decisions(raw_decisions: Any) -> list[dict[str, str]]:
    if not isinstance(raw_decisions, list):
        return []
    out: list[dict[str, str]] = []
    for item in raw_decisions[:25]:
        if isinstance(item, dict):
            target = str(item.get("target") or "resume").strip()
            action = str(item.get("action") or "updated").strip()
            reason = str(item.get("reason") or "").strip()
            if reason:
                out.append({"target": target, "action": action, "reason": reason})
        elif isinstance(item, str) and item.strip():
            out.append({"target": "resume", "action": "updated", "reason": item.strip()})
    return out


def _llm_tailor(
    profile: Profile, job: dict[str, Any], mode: Mode
) -> tuple[Profile, str, bool, str, list[dict[str, str]], LLMCallResult | None]:
    llm = get_llm()
    if not (llm.has_groq or llm.has_gemini):
        t, c, needed, cl_rat, decs = _heuristic_tailor(profile, job, mode)
        return t, c, needed, cl_rat, decs, None

    ws = profile.writing_style
    cv = profile.cv_style

    intensity = {
        "off": "Do not rewrite bullets or summary. Only reorder skills to match the JD.",
        "honest": (
            "Rewrite bullets and summary for clarity, user CV style, and JD keyword alignment. "
            "Never invent employers, titles, dates, tools, or metrics. Only rephrase real experience."
        ),
        "aggressive": (
            "Strongly rephrase bullets and summary for maximum JD fit and user CV style, "
            "while still never inventing employers, titles, dates, tools, or numeric metrics absent from source."
        ),
    }[mode]

    length_guide = {
        "short": "120-180 words (2-3 tight paragraphs)",
        "medium": "200-280 words (3 paragraphs)",
        "detailed": "300-400 words (3-4 paragraphs)",
    }[ws.length]

    policy_rule = {
        "never": "Set cover_letter_needed=false and cover_letter=\"\". Explain in cover_letter_rationale that user policy is 'never'.",
        "always": f"Set cover_letter_needed=true and write cover_letter ({length_guide}) matching the user's writing_style and sample_letter.",
        "auto": (
            "Decide whether a cover letter adds real value for this specific job (e.g. JD mentions a cover letter / "
            "mission-alignment / narrative, or candidate is making a pivot worth explaining). "
            "If NOT necessary, set cover_letter_needed=false and cover_letter=\"\" and explain why in cover_letter_rationale. "
            f"If necessary, set cover_letter_needed=true and write cover_letter ({length_guide}) strictly in the user's writing_style."
        ),
    }[ws.cover_letter_policy]

    system = (
        "You are a transparent, style-faithful resume tailoring and letter-writing assistant. "
        "Return a JSON object with keys:\n"
        "- tailored: {headline, summary, skills[], work_experience[{company, title, start_date, end_date, location, bullets[]}]}\n"
        "- decisions: array of {target, action, reason} explaining EVERY meaningful change (e.g. target='summary', 'skills', 'work[0].bullets[1]', 'cover_letter'). Be concrete and cite JD requirements.\n"
        "- cover_letter_needed: boolean\n"
        "- cover_letter_rationale: string explaining why the cover letter was written or skipped\n"
        "- cover_letter: string (empty string if cover_letter_needed is false)\n\n"
        f"Mode rules: {intensity}\n"
        f"CV style rules: template={cv.template}; bullet_style='{cv.bullet_style}'; "
        f"max_bullets_per_role={cv.max_bullets_per_role}; "
        f"extra_cv_instructions='{cv.custom_instructions}'.\n"
        f"Cover letter policy: {policy_rule}\n"
        f"Writing style rules: tone='{ws.tone}'; structure='{ws.structure}'; "
        f"themes={ws.themes}; avoid_phrases={ws.avoid_phrases}; "
        f"extra_writing_instructions='{ws.custom_instructions}'. "
        "If sample_letter is provided, mirror its cadence, directness, and sentence rhythm without copying unrelated facts. "
        "NEVER use any phrase in avoid_phrases. Keep exact same number of work_experience entries and identical company names and date ranges."
    )

    payload = {
        "mode": mode,
        "cv_style": cv.model_dump(),
        "writing_style": {
            **ws.model_dump(),
            "sample_letter": ws.sample_letter[:2500],
        },
        "profile": {
            "headline": profile.headline,
            "summary": profile.summary,
            "skills": profile.skills,
            "work_experience": [w.model_dump() for w in profile.work_experience],
            "education": [e.model_dump() for e in profile.education],
        },
        "job": {
            "title": job.get("title"),
            "company": job.get("company"),
            "location": job.get("location"),
            "ats": job.get("ats"),
            "description": (job.get("description") or "")[:6000],
        },
    }

    data, meta = llm.complete_json_traced(system, json.dumps(payload, ensure_ascii=False), smart=True)
    raw = data.get("tailored") or data
    tailored = profile.model_copy(deep=True)
    if isinstance(raw, dict):
        if "summary" in raw and isinstance(raw.get("summary"), str) and raw["summary"].strip():
            tailored.summary = raw["summary"].strip()
        if "headline" in raw and isinstance(raw.get("headline"), str) and raw["headline"].strip():
            tailored.headline = raw["headline"].strip()
        if isinstance(raw.get("skills"), list) and raw["skills"]:
            tailored.skills = [str(s).strip() for s in raw["skills"] if str(s).strip()]
        if isinstance(raw.get("work_experience"), list) and raw["work_experience"]:
            max_b = max(1, cv.max_bullets_per_role)
            for i, w in enumerate(raw["work_experience"]):
                if i >= len(tailored.work_experience):
                    break
                if isinstance(w, dict) and isinstance(w.get("bullets"), list):
                    cleaned = [str(b).strip() for b in w["bullets"] if str(b).strip()]
                    if cleaned:
                        tailored.work_experience[i].bullets = cleaned[:max_b]

    decisions = _normalize_decisions(data.get("decisions"))

    # Enforce user's cover_letter_policy deterministically even if LLM drifts
    if ws.cover_letter_policy == "never":
        cl_needed = False
        cl_rationale = "Skipped: user writing style policy is 'never'."
        cover = ""
    else:
        raw_cover = str(data.get("cover_letter") or "").strip()
        raw_needed = data.get("cover_letter_needed")
        cl_rationale = str(data.get("cover_letter_rationale") or "").strip()
        if ws.cover_letter_policy == "always":
            cl_needed = True
            if not raw_cover:
                _, _, raw_cover = _decide_heuristic_cover_letter(tailored, job)
            cover = raw_cover
            cl_rationale = cl_rationale or f"Written in '{ws.tone}' style (policy: always)."
        else:
            cl_needed = bool(raw_needed) if isinstance(raw_needed, bool) else bool(raw_cover)
            cover = raw_cover if cl_needed else ""
            if cl_needed and not cover:
                _, _, cover = _decide_heuristic_cover_letter(tailored, job)
            cl_rationale = cl_rationale or (
                f"Written (auto policy) using '{ws.tone}' voice."
                if cl_needed
                else "Skipped (auto policy): role does not benefit from a cover letter."
            )

    if not any(d["target"] == "cover_letter" for d in decisions):
        decisions.append(
            {
                "target": "cover_letter",
                "action": "written" if cl_needed else "skipped",
                "reason": cl_rationale,
            }
        )

    return tailored, cover, cl_needed, cl_rationale, decisions, meta


def tailor_for_job(
    profile: Profile,
    job: dict[str, Any],
    *,
    mode: Mode = "honest",
) -> dict[str, Any]:
    job_id = int(job["id"]) if job.get("id") is not None else None
    meta: LLMCallResult | None = None

    if mode == "off":
        tailored, cover, cl_needed, cl_rationale, decisions = _heuristic_tailor(profile, job, mode)
    else:
        tailored, cover, cl_needed, cl_rationale, decisions, meta = _llm_tailor(profile, job, mode)

    style_snapshot = {
        "cv_style": {
            "template": profile.cv_style.template,
            "font": profile.cv_style.font,
            "accent_color": profile.cv_style.accent_color,
            "density": profile.cv_style.density,
            "bullet_style": profile.cv_style.bullet_style,
            "max_bullets_per_role": profile.cv_style.max_bullets_per_role,
        },
        "writing_style": {
            "cover_letter_policy": profile.writing_style.cover_letter_policy,
            "tone": profile.writing_style.tone,
            "length": profile.writing_style.length,
            "has_sample_letter": bool(profile.writing_style.sample_letter.strip()),
        },
    }

    provider_used = meta.provider if meta else "heuristic"
    model_used = meta.model if meta else f"mode={mode}"
    latency_ms = meta.latency_ms if meta else 0

    record_trace(
        job_id=job_id,
        stage="tailor",
        provider=provider_used,
        model=model_used,
        latency_ms=latency_ms,
        status="fallback" if (meta and meta.fallback_from) else "ok",
        summary=(
            f"Tailored resume ({mode}, {profile.cv_style.template} CV) with {len(decisions)} decision(s); "
            f"cover letter {'written' if cl_needed else 'skipped'}"
        ),
        rationale=(
            f"Fallback from {meta.fallback_from} ({meta.fallback_error}). {cl_rationale}"
            if (meta and meta.fallback_from)
            else cl_rationale
        ),
        details={
            "mode": mode,
            "decisions": decisions,
            "cover_letter_needed": cl_needed,
            "cover_letter_rationale": cl_rationale,
            "style": style_snapshot,
            "fallback_from": meta.fallback_from if meta else None,
        },
    )

    honesty = honesty_check(profile, tailored)
    if not honesty["ok"] and mode != "off":
        flagged = honesty["flags"]
        tailored, cover, cl_needed, cl_rationale, h_decisions = _heuristic_tailor(profile, job, "off")
        decisions = [
            {
                "target": "honesty_gate",
                "action": "reverted_to_heuristic",
                "reason": f"Blocked unverified claims ({'; '.join(flagged[:3])}); kept safe skill reorder only.",
            },
            *h_decisions,
        ]
        honesty = {
            **honesty_check(profile, tailored),
            "flags": flagged,
            "fallback": "heuristic_after_honesty_fail",
        }
        record_trace(
            job_id=job_id,
            stage="honesty_gate",
            provider="rule",
            model="lexical_guard",
            status="flagged",
            summary=f"Honesty gate flagged {len(flagged)} issue(s) — reverted to safe reorder",
            rationale="; ".join(flagged[:4]),
            details={"flags": flagged, "fallback": "heuristic_after_honesty_fail"},
        )
    else:
        record_trace(
            job_id=job_id,
            stage="honesty_gate",
            provider="rule",
            model="lexical_guard",
            status="ok",
            summary="Honesty gate passed — no fabricated employers, schools, or metrics",
            rationale="Every employer, school, and metric verified against master profile.",
            details={"flags": []},
        )

    changes = resume_diff(profile, tailored)
    # Attach matched decision rationale onto each diff item for direct UI display
    for ch in changes:
        path = ch["path"]
        match = next(
            (d["reason"] for d in decisions if d["target"] == path or path.startswith(d["target"])),
            None,
        )
        if match:
            ch["reason"] = match

    pdf_path = tailor_pdf_path(int(job["id"]))
    render_resume_pdf(tailored, pdf_path)

    record_trace(
        job_id=job_id,
        stage="pdf_render",
        provider="rule",
        model=f"fpdf2/{tailored.cv_style.template}",
        status="ok",
        summary=(
            f"Rendered {tailored.cv_style.template} PDF "
            f"({tailored.cv_style.font}, {tailored.cv_style.accent_color}, {tailored.cv_style.density})"
        ),
        rationale=f"Applied user CV style section order: {' -> '.join(tailored.cv_style.section_order)}.",
        details={
            "pdf_name": pdf_path.name,
            "diff_count": len(changes),
            "cv_style": style_snapshot["cv_style"],
        },
    )

    return {
        "mode": mode,
        "original": profile.model_dump(),
        "tailored": tailored.model_dump(),
        "cover_letter": cover,
        "cover_letter_needed": cl_needed,
        "cover_letter_rationale": cl_rationale,
        "decisions": decisions,
        "style_snapshot": style_snapshot,
        "diff": changes,
        "honesty": honesty,
        "pdf_path": str(pdf_path),
    }
