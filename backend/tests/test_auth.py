"""Account flows, CSRF, and cross-tenant isolation.

Callers: pytest, collected by backend/pyproject.toml testpaths = ["tests"].
API: GET /api/health, GET /api/profile, PUT /api/profile, POST /api/auth/signup,
POST /api/auth/verify, POST /api/auth/login, GET /api/jobs/{id}, GET /api/tailors,
GET /api/applications.
Schema: users, sessions, jobs, matches.
User instruction: "For auth we will go with email/pass + verify, google auth."
"""

from __future__ import annotations

import sqlite3

from fastapi.testclient import TestClient

from app.db import connect, get_db, init_db, utcnow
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


def test_verify_link_works_once_and_delete_removes_the_desk():
    from app.auth.mailer import enable_test_outbox
    from app.auth.paths import user_root

    with TestClient(create_app()) as client:
        client.headers.update(auth_headers())
        outbox = enable_test_outbox()
        client.post(
            "/api/auth/signup",
            json={"email": "once@example.com", "password": TEST_PASSWORD, "displayName": "Once"},
        )
        token = token_from_mail(outbox[-1]["body"])
        first = client.post("/api/auth/verify", json={"token": token})
        assert first.status_code == 200
        user_id = first.json()["id"]
        again = client.post("/api/auth/verify", json={"token": token})
        assert again.status_code == 400
        root = user_root(user_id)
        root.mkdir(parents=True, exist_ok=True)
        (root / "note.txt").write_text("private", encoding="utf-8")
        deleted = client.request(
            "DELETE",
            "/api/me",
            json={"confirmEmail": "once@example.com", "password": TEST_PASSWORD},
        )
        assert deleted.status_code == 204
        assert not root.exists()
        assert client.get("/api/me").status_code == 401
        with get_db() as conn:
            leftover = conn.execute("SELECT COUNT(*) AS n FROM profiles WHERE user_id = ?", (user_id,)).fetchone()
        assert leftover["n"] == 0


def test_init_db_migrates_a_pre_accounts_database(tmp_path):
    """A desk created before accounts must boot, keep rows, and leave them unowned."""
    legacy = tmp_path / "legacy.db"
    conn = sqlite3.connect(legacy)
    conn.executescript(
        """
        CREATE TABLE jobs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          external_id TEXT NOT NULL,
          ats TEXT NOT NULL,
          company TEXT NOT NULL,
          title TEXT NOT NULL,
          location TEXT,
          remote INTEGER DEFAULT 0,
          url TEXT NOT NULL,
          apply_url TEXT,
          description TEXT,
          raw_json TEXT,
          first_seen_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(ats, external_id)
        );
        CREATE TABLE matches (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          job_id INTEGER NOT NULL UNIQUE,
          score INTEGER NOT NULL,
          verdict TEXT NOT NULL,
          reasons_json TEXT NOT NULL,
          scored_at TEXT NOT NULL
        );
        CREATE TABLE applications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          job_id INTEGER NOT NULL,
          status TEXT NOT NULL,
          notes TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE tailors (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          job_id INTEGER NOT NULL UNIQUE,
          mode TEXT NOT NULL,
          status TEXT NOT NULL,
          original_json TEXT NOT NULL,
          tailored_json TEXT NOT NULL,
          cover_letter TEXT,
          diff_json TEXT NOT NULL,
          honesty_json TEXT NOT NULL,
          pdf_path TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE applies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          job_id INTEGER NOT NULL UNIQUE,
          status TEXT NOT NULL,
          filled_json TEXT NOT NULL,
          missing_json TEXT NOT NULL,
          screenshot_path TEXT,
          approval_code TEXT,
          error TEXT,
          apply_url TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE ai_traces (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at TEXT NOT NULL,
          job_id INTEGER,
          stage TEXT NOT NULL,
          provider TEXT NOT NULL,
          model TEXT DEFAULT '',
          latency_ms INTEGER DEFAULT 0,
          status TEXT NOT NULL,
          summary TEXT NOT NULL,
          rationale TEXT DEFAULT '',
          details_json TEXT NOT NULL
        );
        CREATE TABLE profile (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          data_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO jobs (
          id, external_id, ats, company, title, url, first_seen_at, updated_at
        ) VALUES (7, 'ext-7', 'greenhouse', 'Acme', 'Engineer', 'https://example.com/7', 't', 't');
        INSERT INTO matches (id, job_id, score, verdict, reasons_json, scored_at)
        VALUES (3, 7, 88, 'apply', '[]', 't');
        INSERT INTO applications (id, job_id, status, notes, created_at, updated_at)
        VALUES (4, 7, 'saved', '', 't', 't');
        INSERT INTO tailors (
          id, job_id, mode, status, original_json, tailored_json, diff_json, honesty_json,
          created_at, updated_at
        ) VALUES (5, 7, 'tailor', 'ready', '{}', '{}', '[]', '{}', 't', 't');
        INSERT INTO applies (
          id, job_id, status, filled_json, missing_json, created_at, updated_at
        ) VALUES (6, 7, 'filled', '{}', '[]', 't', 't');
        INSERT INTO ai_traces (
          id, created_at, job_id, stage, provider, status, summary, details_json
        ) VALUES (8, 't', 7, 'score', 'groq', 'ok', 'scored', '{}');
        INSERT INTO profile (id, data_json, updated_at) VALUES (1, '{"headline":"legacy"}', 't');
        """
    )
    conn.commit()
    conn.close()

    migrated = connect(legacy)
    try:
        init_db(migrated)
        init_db(migrated)
        match = migrated.execute("SELECT id, job_id, user_id, score FROM matches").fetchone()
        tailor = migrated.execute(
            "SELECT id, user_id, cover_letter_needed, decisions_json FROM tailors"
        ).fetchone()
        apply = migrated.execute("SELECT id, user_id, status FROM applies").fetchone()
        application = migrated.execute("SELECT id, user_id, status FROM applications").fetchone()
        trace = migrated.execute("SELECT id, user_id, summary FROM ai_traces").fetchone()
        profile = migrated.execute("SELECT data_json FROM profile WHERE id = 1").fetchone()
        index = migrated.execute(
            "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_matches_user'"
        ).fetchone()
    finally:
        migrated.close()

    assert match["id"] == 3 and match["job_id"] == 7 and match["score"] == 88
    assert match["user_id"] is None
    assert tailor["id"] == 5 and tailor["user_id"] is None
    assert tailor["cover_letter_needed"] == 1
    assert tailor["decisions_json"] == "[]"
    assert apply["id"] == 6 and apply["user_id"] is None and apply["status"] == "filled"
    assert application["id"] == 4 and application["user_id"] is None
    assert trace["id"] == 8 and trace["user_id"] is None and trace["summary"] == "scored"
    assert profile["data_json"] == '{"headline":"legacy"}'
    assert index is not None
