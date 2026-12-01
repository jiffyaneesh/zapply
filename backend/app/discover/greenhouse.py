from __future__ import annotations

import httpx

from app.discover.normalize import NormalizedJob, looks_remote, strip_html

BASE = "https://boards-api.greenhouse.io/v1/boards"


async def fetch_jobs(board_token: str, company: str, client: httpx.AsyncClient) -> list[NormalizedJob]:
    url = f"{BASE}/{board_token}/jobs"
    res = await client.get(url, params={"content": "true"})
    res.raise_for_status()
    data = res.json()
    jobs: list[NormalizedJob] = []
    for j in data.get("jobs", []):
        location = (j.get("location") or {}).get("name") or ""
        content = strip_html(j.get("content") or "")
        jobs.append(
            NormalizedJob(
                external_id=str(j["id"]),
                ats="greenhouse",
                company=company,
                title=j.get("title") or "",
                location=location,
                remote=looks_remote(location),
                url=j.get("absolute_url") or "",
                apply_url=j.get("absolute_url") or "",
                description=content,
                raw=j,
            )
        )
    return jobs
