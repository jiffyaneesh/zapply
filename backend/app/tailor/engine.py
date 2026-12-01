from __future__ import annotations

import json
from typing import Any, Literal

from app.llm.router import get_llm
from app.profile.schema import Profile
from app.tailor.diff import resume_diff
from app.tailor.honesty import honesty_check
from app.tailor.pdf import render_resume_pdf, tailor_pdf_path

Mode = Literal["off", "honest", "aggressive"]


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
    data = llm.complete_json(system, text[:20000], smart=True)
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
    return profile


def _heuristic_tailor(profile: Profile, job: dict[str, Any], mode: Mode) -> tuple[Profile, str]:
    tailored = profile.model_copy(deep=True)
    title = job.get("title") or ""
    company = job.get("company") or ""
    desc = (job.get("description") or "").lower()
    # Reorder skills: JD hits first
    hits = [s for s in tailored.skills if s.lower() in desc]
    rest = [s for s in tailored.skills if s not in hits]
    tailored.skills = hits + rest
    if mode != "off" and tailored.summary:
        tailored.summary = (
            f"{tailored.summary.rstrip()} Seeking impact as {title} at {company}."
        )
    cover = (
        f"I'm interested in the {title} role at {company}. "
        f"My background in {', '.join(tailored.skills[:5]) or 'software'} aligns with this role."
    )
    return tailored, cover


def _llm_tailor(profile: Profile, job: dict[str, Any], mode: Mode) -> tuple[Profile, str]:
    llm = get_llm()
    if not (llm.has_groq or llm.has_gemini):
        return _heuristic_tailor(profile, job, mode)

    intensity = {
        "off": "Do not rewrite bullets or summary. Only reorder skills to match the JD. Cover letter short.",
        "honest": "Rewrite bullets and summary for clarity and JD keyword alignment. Never invent employers, titles, dates, tools, or metrics. Only rephrase real experience.",
        "aggressive": "Strongly rephrase for impact and JD fit, still never invent employers, titles, dates, tools, or numeric results not present in the source resume.",
    }[mode]

    system = (
        "You tailor a resume for one job. Return JSON with keys: "
        "tailored (same shape as input profile fields: headline, summary, skills, work_experience, education, personal), "
        "cover_letter (string). "
        f"Mode rules: {intensity} "
        "Keep the same number of jobs. Keep company names and date ranges identical."
    )
    payload = {
        "mode": mode,
        "profile": profile.model_dump(),
        "job": {
            "title": job.get("title"),
            "company": job.get("company"),
            "location": job.get("location"),
            "description": (job.get("description") or "")[:6000],
        },
    }
    data = llm.complete_json(system, json.dumps(payload), smart=True)
    raw = data.get("tailored") or data
    tailored = profile.model_copy(deep=True)
    if isinstance(raw, dict):
        if "summary" in raw:
            tailored.summary = raw.get("summary") or tailored.summary
        if "headline" in raw:
            tailored.headline = raw.get("headline") or tailored.headline
        if isinstance(raw.get("skills"), list):
            tailored.skills = [str(s) for s in raw["skills"]]
        if isinstance(raw.get("work_experience"), list) and raw["work_experience"]:
            # merge bullets onto existing roles by index; keep company/dates from original
            for i, w in enumerate(raw["work_experience"]):
                if i >= len(tailored.work_experience):
                    break
                if isinstance(w, dict) and isinstance(w.get("bullets"), list):
                    tailored.work_experience[i].bullets = [str(b) for b in w["bullets"]]
                if isinstance(w, dict) and w.get("title") and mode == "aggressive":
                    # still keep company/dates; title change only if same company role rename — skip for honesty
                    pass
    cover = str(data.get("cover_letter") or "")
    if not cover:
        _, cover = _heuristic_tailor(profile, job, mode)
    return tailored, cover


def tailor_for_job(
    profile: Profile,
    job: dict[str, Any],
    *,
    mode: Mode = "honest",
) -> dict[str, Any]:
    if mode == "off":
        tailored, cover = _heuristic_tailor(profile, job, mode)
    else:
        tailored, cover = _llm_tailor(profile, job, mode)

    honesty = honesty_check(profile, tailored)
    if not honesty["ok"] and mode != "off":
        # Fall back to heuristic reorder-only rather than ship invented claims
        tailored, cover = _heuristic_tailor(profile, job, "off")
        honesty = {
            **honesty_check(profile, tailored),
            "flags": honesty["flags"],
            "fallback": "heuristic_after_honesty_fail",
        }

    changes = resume_diff(profile, tailored)
    pdf_path = tailor_pdf_path(int(job["id"]))
    render_resume_pdf(tailored, pdf_path)

    return {
        "mode": mode,
        "original": profile.model_dump(),
        "tailored": tailored.model_dump(),
        "cover_letter": cover,
        "diff": changes,
        "honesty": honesty,
        "pdf_path": str(pdf_path),
    }
