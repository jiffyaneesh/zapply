from __future__ import annotations

import httpx

from app.discover.normalize import NormalizedJob, looks_remote

BASE = "https://api.ashbyhq.com/posting-api/job-board"


async def fetch_jobs(board_token: str, company: str, client: httpx.AsyncClient) -> list[NormalizedJob]:
    url = f"{BASE}/{board_token}"
    res = await client.get(url, params={"includeCompensation": "true"})
    res.raise_for_status()
    data = res.json()
    jobs: list[NormalizedJob] = []
    for j in data.get("jobs", []):
        if j.get("isListed") is False:
            continue
        location = j.get("location") or ""
        workplace = j.get("workplaceType")
        remote_flag = j.get("isRemote")
        jobs.append(
            NormalizedJob(
                external_id=str(j.get("id") or j.get("jobUrl") or j.get("applyUrl")),
                ats="ashby",
                company=company,
                title=j.get("title") or "",
                location=location,
                remote=looks_remote(location, remote_flag, workplace),
                url=j.get("jobUrl") or "",
                apply_url=j.get("applyUrl") or j.get("jobUrl") or "",
                description=j.get("descriptionPlain") or "",
                raw=j,
            )
        )
    return jobs
