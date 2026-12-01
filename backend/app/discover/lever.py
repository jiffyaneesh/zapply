from __future__ import annotations

import httpx

from app.discover.normalize import NormalizedJob, looks_remote, strip_html

BASE = "https://api.lever.co/v0/postings"


async def fetch_jobs(board_token: str, company: str, client: httpx.AsyncClient) -> list[NormalizedJob]:
    url = f"{BASE}/{board_token}"
    res = await client.get(url, params={"mode": "json"})
    res.raise_for_status()
    data = res.json()
    if not isinstance(data, list):
        data = data.get("data") or []
    jobs: list[NormalizedJob] = []
    for j in data:
        cats = j.get("categories") or {}
        location = cats.get("location") or ""
        workplace = j.get("workplaceType") or ""
        desc = j.get("descriptionPlain") or strip_html(j.get("description") or "")
        jobs.append(
            NormalizedJob(
                external_id=str(j.get("id") or j.get("createdAt")),
                ats="lever",
                company=company,
                title=j.get("text") or "",
                location=location,
                remote=looks_remote(location, workplace),
                url=j.get("hostedUrl") or "",
                apply_url=j.get("applyUrl") or j.get("hostedUrl") or "",
                description=desc,
                raw=j,
            )
        )
    return jobs
