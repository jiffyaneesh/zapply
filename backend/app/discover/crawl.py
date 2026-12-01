from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import httpx

from app.config import get_settings
from app.db import dumps, get_db, utcnow
from app.discover import ashby, greenhouse, lever
from app.discover.normalize import NormalizedJob

FETCHERS = {
    "greenhouse": greenhouse.fetch_jobs,
    "lever": lever.fetch_jobs,
    "ashby": ashby.fetch_jobs,
}


def seed_companies(path: Path | None = None) -> int:
    settings = get_settings()
    companies_path = path or settings.companies_path
    raw = json.loads(companies_path.read_text())
    inserted = 0
    with get_db() as conn:
        for c in raw:
            cur = conn.execute(
                """
                INSERT INTO companies (name, ats, board_token)
                VALUES (?, ?, ?)
                ON CONFLICT(ats, board_token) DO UPDATE SET name = excluded.name
                """,
                (c["name"], c["ats"], c["board_token"]),
            )
            inserted += cur.rowcount
    return inserted


def upsert_job(conn: Any, job: NormalizedJob) -> int:
    now = utcnow()
    conn.execute(
        """
        INSERT INTO jobs (
          external_id, ats, company, title, location, remote, url, apply_url,
          description, raw_json, first_seen_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(ats, external_id) DO UPDATE SET
          title = excluded.title,
          location = excluded.location,
          remote = excluded.remote,
          url = excluded.url,
          apply_url = excluded.apply_url,
          description = excluded.description,
          raw_json = excluded.raw_json,
          updated_at = excluded.updated_at
        """,
        (
            job.external_id,
            job.ats,
            job.company,
            job.title,
            job.location,
            1 if job.remote else 0,
            job.url,
            job.apply_url,
            job.description,
            dumps(job.raw),
            now,
            now,
        ),
    )
    row = conn.execute(
        "SELECT id FROM jobs WHERE ats = ? AND external_id = ?",
        (job.ats, job.external_id),
    ).fetchone()
    return int(row["id"])


async def crawl_company(name: str, ats: str, board_token: str) -> dict[str, Any]:
    fetcher = FETCHERS.get(ats)
    if not fetcher:
        return {"company": name, "ats": ats, "ok": False, "error": f"unsupported ats: {ats}", "count": 0}

    try:
        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            jobs = await fetcher(board_token, name, client)
    except Exception as exc:
        return {"company": name, "ats": ats, "ok": False, "error": str(exc), "count": 0}

    with get_db() as conn:
        for job in jobs:
            upsert_job(conn, job)

    return {"company": name, "ats": ats, "ok": True, "count": len(jobs)}


async def crawl_all() -> dict[str, Any]:
    with get_db() as conn:
        rows = conn.execute("SELECT name, ats, board_token FROM companies ORDER BY name").fetchall()
    if not rows:
        seed_companies()
        with get_db() as conn:
            rows = conn.execute("SELECT name, ats, board_token FROM companies ORDER BY name").fetchall()

    results = []
    total = 0
    for row in rows:
        result = await crawl_company(row["name"], row["ats"], row["board_token"])
        results.append(result)
        if result.get("ok"):
            total += int(result["count"])
    return {"companies": len(rows), "jobs_upserted": total, "results": results}
