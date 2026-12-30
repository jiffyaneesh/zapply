"""SQLite access for users, sessions, one-time tokens, and linked identities.

Callers: app.auth.routes, app.auth.middleware, app.auth.claim.
Schema: users, sessions, auth_tokens, oauth_accounts.
API: /api/auth/*, /api/me/*.
User instruction: "For auth we will go with email/pass + verify, google auth."
"""

from __future__ import annotations

import hashlib
import logging
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any

from app.auth.security import SESSION_IDLE, SESSION_TOUCH, SESSION_TTL, new_token, token_digest
from app.db import utcnow

log = logging.getLogger("zapply.auth")

_USER_COLS = "id, email, email_verified_at, password_hash, display_name, created_at"


def _row(row: sqlite3.Row | None) -> dict[str, Any] | None:
    return dict(row) if row is not None else None


def user_by_email(conn: sqlite3.Connection, email: str) -> dict[str, Any] | None:
    return _row(conn.execute(f"SELECT {_USER_COLS} FROM users WHERE email = ?", (email,)).fetchone())


def user_by_id(conn: sqlite3.Connection, user_id: int) -> dict[str, Any] | None:
    return _row(conn.execute(f"SELECT {_USER_COLS} FROM users WHERE id = ?", (user_id,)).fetchone())


def create_user(
    conn: sqlite3.Connection,
    email: str,
    password_hash: str | None,
    display_name: str,
    verified: bool,
) -> dict[str, Any]:
    now = utcnow()
    cur = conn.execute(
        """
        INSERT INTO users (email, password_hash, display_name, email_verified_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (email, password_hash, display_name, now if verified else None, now, now),
    )
    user = user_by_id(conn, int(cur.lastrowid))
    assert user is not None
    return user


def mark_verified(conn: sqlite3.Connection, user_id: int) -> None:
    conn.execute(
        """
        UPDATE users
        SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ?
        WHERE id = ?
        """,
        (utcnow(), utcnow(), user_id),
    )


def set_password(conn: sqlite3.Connection, user_id: int, password_hash: str | None) -> None:
    conn.execute(
        "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
        (password_hash, utcnow(), user_id),
    )


def set_display_name(conn: sqlite3.Connection, user_id: int, name: str) -> None:
    conn.execute(
        "UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?",
        (name, utcnow(), user_id),
    )


_OWNED_TABLES = (
    "sessions",
    "auth_tokens",
    "oauth_accounts",
    "profiles",
    "user_llm",
    "matches",
    "tailors",
    "applies",
    "applications",
    "ai_traces",
)


def delete_user(conn: sqlite3.Connection, user_id: int) -> None:
    # Migrated databases added user_id without a foreign key, so cascade alone
    # would leave personal rows behind. Table names are a fixed allowlist.
    for table in _OWNED_TABLES:
        conn.execute(f"DELETE FROM {table} WHERE user_id = ?", (user_id,))
    conn.execute("DELETE FROM users WHERE id = ?", (user_id,))


def linked_providers(conn: sqlite3.Connection, user_id: int) -> list[str]:
    rows = conn.execute(
        "SELECT provider FROM oauth_accounts WHERE user_id = ? ORDER BY provider",
        (user_id,),
    ).fetchall()
    return [row["provider"] for row in rows]


def oauth_user(conn: sqlite3.Connection, provider: str, subject: str) -> dict[str, Any] | None:
    row = conn.execute(
        """
        SELECT u.id, u.email, u.email_verified_at, u.password_hash, u.display_name, u.created_at
        FROM oauth_accounts o JOIN users u ON u.id = o.user_id
        WHERE o.provider = ? AND o.subject = ?
        """,
        (provider, subject),
    ).fetchone()
    return _row(row)


def link_oauth(
    conn: sqlite3.Connection, provider: str, subject: str, user_id: int, email: str
) -> None:
    conn.execute(
        """
        INSERT INTO oauth_accounts (provider, subject, user_id, email, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(provider, subject) DO UPDATE SET user_id = excluded.user_id, email = excluded.email
        """,
        (provider, subject, user_id, email, utcnow()),
    )


def issue_token(conn: sqlite3.Connection, user_id: int, purpose: str, ttl: timedelta) -> str:
    conn.execute(
        "UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND purpose = ? AND used_at IS NULL",
        (utcnow(), user_id, purpose),
    )
    token, digest = new_token()
    expires = (datetime.now(timezone.utc) + ttl).isoformat()
    conn.execute(
        """
        INSERT INTO auth_tokens (token_hash, user_id, purpose, expires_at)
        VALUES (?, ?, ?, ?)
        """,
        (digest, user_id, purpose, expires),
    )
    return token


def peek_token(conn: sqlite3.Connection, token: str, purpose: str) -> int | None:
    if not token or len(token) > 128:
        return None
    row = conn.execute(
        """
        SELECT user_id, expires_at, used_at FROM auth_tokens
        WHERE token_hash = ? AND purpose = ?
        """,
        (token_digest(token), purpose),
    ).fetchone()
    if row is None or row["used_at"] is not None:
        return None
    if row["expires_at"] <= datetime.now(timezone.utc).isoformat():
        return None
    return int(row["user_id"])


def consume_token(conn: sqlite3.Connection, token: str, purpose: str) -> int | None:
    user_id = peek_token(conn, token, purpose)
    if user_id is None:
        return None
    cur = conn.execute(
        """
        UPDATE auth_tokens SET used_at = ?
        WHERE token_hash = ? AND purpose = ? AND used_at IS NULL
        """,
        (utcnow(), token_digest(token), purpose),
    )
    if cur.rowcount != 1:
        return None
    return user_id


def create_session(conn: sqlite3.Connection, user_id: int, user_agent: str, ip: str) -> str:
    token, digest = new_token()
    now = datetime.now(timezone.utc)
    conn.execute(
        """
        INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at, user_agent, ip)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            digest,
            user_id,
            now.isoformat(),
            now.isoformat(),
            (now + SESSION_TTL).isoformat(),
            user_agent[:300],
            ip[:64],
        ),
    )
    return token


def session_user(conn: sqlite3.Connection, token: str) -> tuple[dict[str, Any], str] | None:
    if not token or len(token) > 128:
        return None
    digest = token_digest(token)
    row = conn.execute(
        """
        SELECT s.last_seen_at, s.expires_at,
               u.id, u.email, u.email_verified_at, u.password_hash, u.display_name, u.created_at
        FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
        """,
        (digest,),
    ).fetchone()
    if row is None:
        return None
    now = datetime.now(timezone.utc)
    last_seen = datetime.fromisoformat(row["last_seen_at"])
    expires = datetime.fromisoformat(row["expires_at"])
    if expires <= now or last_seen + SESSION_IDLE <= now:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (digest,))
        return None
    if last_seen + SESSION_TOUCH <= now:
        conn.execute(
            "UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?",
            (now.isoformat(), digest),
        )
    user = {key: row[key] for key in ("id", "email", "email_verified_at", "password_hash", "display_name", "created_at")}
    return user, digest


def delete_session(conn: sqlite3.Connection, digest: str) -> None:
    conn.execute("DELETE FROM sessions WHERE token_hash = ?", (digest,))


def delete_sessions(conn: sqlite3.Connection, user_id: int, keep_digest: str | None = None) -> int:
    if keep_digest is None:
        cur = conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    else:
        cur = conn.execute(
            "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
            (user_id, keep_digest),
        )
    return cur.rowcount or 0


def list_sessions(conn: sqlite3.Connection, user_id: int) -> list[dict[str, Any]]:
    rows = conn.execute(
        """
        SELECT token_hash, created_at, last_seen_at, user_agent, ip
        FROM sessions WHERE user_id = ?
        ORDER BY last_seen_at DESC
        """,
        (user_id,),
    ).fetchall()
    return [dict(row) for row in rows]


def session_public_id(token_hash: str) -> str:
    return hashlib.sha256(f"session:{token_hash}".encode()).hexdigest()[:16]


def delete_session_by_public_id(conn: sqlite3.Connection, user_id: int, public_id: str) -> bool:
    for row in list_sessions(conn, user_id):
        if session_public_id(row["token_hash"]) == public_id:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (row["token_hash"],))
            return True
    return False
