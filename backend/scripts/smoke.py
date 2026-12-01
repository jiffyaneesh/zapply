"""ponytail: one runnable check for discover + heuristic score. No LLM keys required."""

from __future__ import annotations

import asyncio
import sys

from app.db import init_db
from app.discover.crawl import crawl_company, seed_companies
from app.match.scorer import score_job
from app.profile.schema import Profile, Preferences


async def main() -> int:
    init_db()
    seed_companies()
    result = await crawl_company("Linear", "ashby", "linear")
    assert result["ok"], result
    assert result["count"] > 0, result

    profile = Profile(
        headline="Engineer",
        skills=["TypeScript", "React"],
        preferences=Preferences(titles=["Engineer"], remote_ok=True, min_match_score=40),
    )
    job = {
        "title": "Software Engineer",
        "company": "Linear",
        "location": "Remote",
        "remote": 1,
        "description": "Build product with TypeScript and React.",
    }
    scored = score_job(job, profile, use_llm=False)
    assert scored["score"] >= 40, scored
    print("smoke ok:", result["count"], "linear jobs; sample score", scored["score"])
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
