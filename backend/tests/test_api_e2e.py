"""HTTP-level e2e: real FastAPI app + real Chromium against local fixture forms."""

from __future__ import annotations

import time
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.db import get_db, utcnow
from app.main import create_app
from app.profile.schema import Profile
from tests.conftest import auth_headers, sign_in
from tests.test_apply_forms import ASHBY_ANSWERS, LEVER_ANSWERS


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("BATCH_DELAY_S", "0")
    with TestClient(create_app()) as test_client:
        sign_in(test_client)
        yield test_client


def save_profile(client: TestClient, profile: Profile, bank: dict[str, str] | None = None) -> None:
    data = profile.model_copy(update={"answer_bank": bank or {}}).model_dump()
    assert client.put("/api/profile", json=data).status_code == 200


def seed_job(apply_url: str, *, ats: str = "lever", external_id: str, score: int | None = None) -> int:
    now = utcnow()
    with get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO jobs (external_id, ats, company, title, url, apply_url, description, first_seen_at, updated_at)
            VALUES (?, ?, 'Fixture Co', 'Designer', ?, ?, 'Design things.', ?, ?)
            """,
            (external_id, ats, apply_url, apply_url, now, now),
        )
        job_id = int(cur.lastrowid)
        if score is not None:
            user = conn.execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()
            conn.execute(
                """
                INSERT INTO matches (user_id, job_id, score, verdict, reasons_json, scored_at)
                VALUES (?, ?, ?, 'strong', '[]', ?)
                """,
                (user["id"], job_id, score, now),
            )
    return job_id


def wait_for_batch(client: TestClient, timeout_s: float = 120) -> dict[str, Any]:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        snapshot = client.get("/api/batches/current").json()
        if snapshot["state"] != "running":
            return snapshot
        time.sleep(0.3)
    raise AssertionError("batch did not finish in time")


def test_readiness_reports_missing_contact_fields(client: TestClient):
    body = client.get("/api/profile/readiness").json()
    assert body["ready"] is False
    assert {"Email", "Phone"} <= set(body["blocking"])


def test_fill_is_refused_until_profile_is_ready(client: TestClient, fixture_url):
    job_id = seed_job(fixture_url("lever_form.html"), external_id="a")
    response = client.post(f"/api/jobs/{job_id}/fill")
    assert response.status_code == 400
    assert "Complete profile first" in response.json()["detail"]


def test_fill_answer_submit_flow_and_duplicate_protection(client: TestClient, profile: Profile, fixture_url):
    save_profile(client, profile)
    job_id = seed_job(fixture_url("lever_form.html"), external_id="flow")

    filled = client.post(f"/api/jobs/{job_id}/fill").json()
    assert filled["status"] == "needs_input"
    assert filled["approval_code"] is None

    ready = client.post(f"/api/applies/{job_id}/answers", json={"answers": LEVER_ANSWERS}).json()
    assert ready["status"] == "ready_submit", ready["missing"]
    code = ready["approval_code"]
    assert code

    assert client.post(f"/api/applies/{job_id}/submit", json={}).status_code == 400
    wrong = client.post(f"/api/applies/{job_id}/submit", json={"approval_code": "nope"})
    assert wrong.status_code == 409 and "invalid approval_code" in wrong.json()["detail"]

    sent = client.post(f"/api/applies/{job_id}/submit", json={"approval_code": code}).json()
    assert sent["status"] == "submitted"
    assert sent["approval_code"] is None

    # Neither a replayed code nor a refill may produce a second application.
    again = client.post(f"/api/applies/{job_id}/submit", json={"approval_code": code})
    assert again.status_code == 409
    refill = client.post(f"/api/jobs/{job_id}/fill")
    assert refill.status_code == 409 and "already submitted" in refill.json()["detail"]


def test_unconfirmed_submit_blocks_refill_until_human_resolves(client: TestClient, profile: Profile, fixture_url):
    save_profile(client, profile, LEVER_ANSWERS)
    job_id = seed_job(fixture_url("lever_form.html") + "?silent=1", external_id="silent")

    code = client.post(f"/api/jobs/{job_id}/fill").json()["approval_code"]
    sent = client.post(f"/api/applies/{job_id}/submit", json={"approval_code": code}).json()
    assert sent["status"] == "unconfirmed"

    assert client.post(f"/api/jobs/{job_id}/fill").status_code == 409
    assert client.post(f"/api/applies/{job_id}/resolve", json={}).status_code == 400

    resolved = client.post(f"/api/applies/{job_id}/resolve", json={"submitted": False}).json()
    assert resolved["status"] == "discarded"
    assert client.post(f"/api/jobs/{job_id}/fill").status_code == 200


def test_daily_submit_cap_is_enforced(client: TestClient, profile: Profile, fixture_url, monkeypatch):
    monkeypatch.setenv("MAX_SUBMITS_PER_DAY", "1")
    save_profile(client, profile, LEVER_ANSWERS)
    first = seed_job(fixture_url("lever_form.html"), external_id="cap-1")
    second = seed_job(fixture_url("lever_form.html"), external_id="cap-2")
    codes = {j: client.post(f"/api/jobs/{j}/fill").json()["approval_code"] for j in (first, second)}

    assert client.post(f"/api/applies/{first}/submit", json={"approval_code": codes[first]}).json()["status"] == "submitted"
    blocked = client.post(f"/api/applies/{second}/submit", json={"approval_code": codes[second]})
    assert blocked.status_code == 409 and "daily submit cap" in blocked.json()["detail"]


def test_batch_fill_then_batch_submit_across_ats(client: TestClient, profile: Profile, fixture_url):
    save_profile(client, profile, {**LEVER_ANSWERS, **ASHBY_ANSWERS})
    lever = seed_job(fixture_url("lever_form.html"), external_id="b-lever")
    ashby = seed_job(fixture_url("ashby_form.html"), ats="ashby", external_id="b-ashby")

    started = client.post("/api/batches", json={"kind": "fill", "job_ids": [lever, ashby, lever]})
    assert started.status_code == 200
    assert started.json()["total"] == 2  # duplicate job id collapsed
    snapshot = wait_for_batch(client)
    assert snapshot["state"] == "done"
    assert {i["status"] for i in snapshot["items"]} == {"ready_submit"}

    approvals = {j: client.get(f"/api/applies/{j}").json()["approval_code"] for j in (lever, ashby)}
    no_codes = client.post("/api/batches", json={"kind": "submit", "job_ids": [lever, ashby], "approvals": {lever: approvals[lever]}})
    assert no_codes.status_code == 400

    client.post("/api/batches", json={"kind": "submit", "job_ids": [lever, ashby], "approvals": approvals})
    snapshot = wait_for_batch(client)
    assert snapshot["state"] == "done"
    assert {i["status"] for i in snapshot["items"]} == {"submitted"}


def test_batch_size_cap_and_candidates(client: TestClient, profile: Profile, fixture_url, monkeypatch):
    monkeypatch.setenv("BATCH_MAX_JOBS", "1")
    save_profile(client, profile, LEVER_ANSWERS)
    scored = seed_job(fixture_url("lever_form.html"), external_id="c-1", score=85)
    low = seed_job(fixture_url("lever_form.html"), external_id="c-2", score=20)
    other = seed_job(fixture_url("lever_form.html"), ats="workday", external_id="c-3", score=95)

    ids = [c["id"] for c in client.get("/api/batches/candidates").json()]
    assert ids == [scored]
    assert low not in ids and other not in ids

    too_many = client.post("/api/batches", json={"kind": "fill", "job_ids": [scored, low]})
    assert too_many.status_code == 400

    client.post("/api/batches", json={"kind": "fill", "job_ids": [scored]})
    wait_for_batch(client)
    assert client.get("/api/batches/candidates").json() == []


def test_batch_aborts_after_consecutive_failures(client: TestClient, profile: Profile, monkeypatch):
    monkeypatch.setenv("BATCH_MAX_CONSECUTIVE_FAILURES", "2")
    with TestClient(create_app()) as strict:
        strict.headers.update(auth_headers())
        sign_in(strict)
        save_profile(strict, profile)
        broken = [
            seed_job("file:///nonexistent/form.html", external_id=f"x-{n}") for n in range(3)
        ]
        strict.post("/api/batches", json={"kind": "fill", "job_ids": broken})
        snapshot = wait_for_batch(strict)
    assert snapshot["state"] == "aborted"
    assert snapshot["done"] == 2
