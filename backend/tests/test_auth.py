"""Account flows, CSRF, and cross-tenant isolation.

Callers: pytest, collected by backend/pyproject.toml testpaths = ["tests"].
API: GET /api/health, GET /api/profile, PUT /api/profile, POST /api/auth/signup,
POST /api/auth/verify, POST /api/auth/login, GET /api/jobs/{id}, GET /api/tailors,
GET /api/applications.
Schema: users, sessions, jobs, matches.
User instruction: "For auth we will go with email/pass + verify, google auth."
"""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.db import get_db, utcnow
from app.main import create_app
from tests.conftest import TEST_EMAIL, TEST_PASSWORD, auth_headers, sign_in, token_from_mail


def test_domain_routes_require_a_session():
    with TestClient(create_app()) as client:
        assert client.get("/api/health").status_code == 200
        assert "llm" not in client.get("/api/health").json()
        denied = client.get("/api/profile")
        assert denied.status_code == 401
        assert denied.json()["code"] == "unauthenticated"


def test_unsafe_methods_need_csrf_and_origin():
    with TestClient(create_app()) as client:
        sign_in(client)
        blocked = client.put(
            "/api/profile",
            json={"headline": "x"},
            headers={"Origin": "http://localhost:5173", "X-Zapply-Csrf": ""},
        )
        assert blocked.status_code == 403
        foreign = client.put(
            "/api/profile",
            json={"headline": "x"},
            headers={"Origin": "https://evil.example", "X-Zapply-Csrf": "1"},
        )
        assert foreign.status_code == 403


def test_signup_does_not_reveal_existing_accounts():
    from app.auth.mailer import enable_test_outbox

    with TestClient(create_app()) as client:
        client.headers.update(auth_headers())
        outbox = enable_test_outbox()
        first = client.post(
            "/api/auth/signup",
            json={"email": TEST_EMAIL, "password": TEST_PASSWORD, "displayName": "Ada"},
        )
        token = token_from_mail(outbox[-1]["body"])
        assert client.post("/api/auth/verify", json={"token": token}).status_code == 200
        again = client.post(
            "/api/auth/signup",
            json={"email": TEST_EMAIL, "password": TEST_PASSWORD, "displayName": "Ada"},
        )
        assert first.status_code == again.status_code == 202
        assert first.json() == again.json() == {"ok": True}


def test_login_hides_unknown_emails():
    with TestClient(create_app()) as client:
        client.headers.update(auth_headers())
        missing = client.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": TEST_PASSWORD},
        )
        sign_in(client)
        client.post("/api/auth/logout")
        wrong = client.post(
            "/api/auth/login",
            json={"email": TEST_EMAIL, "password": "not the right passphrase"},
        )
        assert missing.status_code == wrong.status_code == 401
        assert missing.json() == wrong.json()


def test_second_account_cannot_read_the_first_match():
    with TestClient(create_app()) as owner:
        sign_in(owner, email="owner@example.com")
        now = utcnow()
        with get_db() as conn:
            cur = conn.execute(
                """
                INSERT INTO jobs (external_id, ats, company, title, url, apply_url, description, first_seen_at, updated_at)
                VALUES ('iso-1', 'lever', 'Fixture Co', 'Designer', 'https://example.com', 'https://example.com', 'x', ?, ?)
                """,
                (now, now),
            )
            job_id = int(cur.lastrowid)
            user_id = conn.execute("SELECT id FROM users WHERE email = 'owner@example.com'").fetchone()["id"]
            conn.execute(
                """
                INSERT INTO matches (user_id, job_id, score, verdict, reasons_json, scored_at)
                VALUES (?, ?, 91, 'strong', '[]', ?)
                """,
                (user_id, job_id, now),
            )
        owner_job = owner.get(f"/api/jobs/{job_id}").json()
        assert owner_job["score"] == 91

    with TestClient(create_app()) as other:
        sign_in(other, email="other@example.com")
        other_job = other.get(f"/api/jobs/{job_id}").json()
        assert other_job["score"] is None
        assert other.get("/api/tailors").json() == []
        assert other.get("/api/applications").json() == []
