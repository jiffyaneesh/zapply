"""Dry-run fill against live ATS postings. Never submits.

usage: uv run python scripts/dry_run_fill.py JOB_ID [JOB_ID ...]
"""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

from app.apply.runner import _artifact_dir, _load_job, _load_materials
from app.apply.filler import run_fill
from app.db import init_db
from app.api.routes import load_profile


async def dry_run(job_id: int) -> dict:
    job = _load_job(job_id)
    url = job.get("apply_url") or job["url"]
    profile = load_profile()
    use_profile, cover, pdf = _load_materials(job_id, profile)
    result = await run_fill(
        url,
        profile=use_profile,
        cover_letter=cover,
        resume_pdf=pdf,
        artifact_dir=_artifact_dir(job_id),
        job=job,
        headless=True,
    )
    return {
        "job_id": job_id,
        "ats": job["ats"],
        "company": job["company"],
        "url": url,
        "status": result["status"],
        "error": result.get("error"),
        "filled": [(f.get("label") or f.get("name"), f.get("source")) for f in result["filled"]],
        "missing": [
            (m.get("label") or m.get("name"), m.get("type"), (m.get("draft") or "")[:160])
            for m in result["missing"]
        ],
        "screenshot": result.get("screenshot_path"),
    }


async def main(job_ids: list[int]) -> None:
    init_db()
    for jid in job_ids:
        try:
            out = await dry_run(jid)
        except Exception as exc:  # report and continue to the next posting
            out = {"job_id": jid, "status": "crashed", "error": str(exc)}
        print(json.dumps(out, indent=2, default=str))


if __name__ == "__main__":
    ids = [int(x) for x in sys.argv[1:]]
    if not ids:
        sys.exit("usage: dry_run_fill.py JOB_ID [JOB_ID ...]")
    asyncio.run(main(ids))
