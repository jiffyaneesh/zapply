"""First verified account inherits pre-accounts data and host LLM keys.

Callers: app.auth.routes after email verify and Google sign-in.
Schema: matches, tailors, applies, applications, ai_traces, profile, profiles, user_llm.
User instruction: first verified account claims existing singleton data.
"""

from __future__ import annotations

import logging
import shutil
import sqlite3
from pathlib import Path

from app.auth.crypto import encrypt_secret
from app.auth.paths import data_root, user_root
from app.config import get_settings
from app.db import utcnow

log = logging.getLogger("zapply.auth")

_OWNED = ("matches", "tailors", "applies", "applications", "ai_traces")


def claim_legacy(conn: sqlite3.Connection, user_id: int) -> None:
    """Give unowned rows to the first verified account. Later accounts get nothing."""
    other = conn.execute(
        "SELECT 1 FROM users WHERE id != ? AND email_verified_at IS NOT NULL LIMIT 1",
        (user_id,),
    ).fetchone()
    if other is not None:
        _ensure_profile(conn, user_id)
        return

    claimed = 0
    for table in _OWNED:
        cols = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}
        if "user_id" not in cols:
            continue
        cur = conn.execute(f"UPDATE {table} SET user_id = ? WHERE user_id IS NULL", (user_id,))
        claimed += cur.rowcount or 0

    legacy = conn.execute("SELECT data_json FROM profile WHERE id = 1").fetchone()
    existing = conn.execute("SELECT 1 FROM profiles WHERE user_id = ?", (user_id,)).fetchone()
    if legacy and not existing:
        conn.execute(
            "INSERT INTO profiles (user_id, data_json, updated_at) VALUES (?, ?, ?)",
            (user_id, legacy["data_json"], utcnow()),
        )
        claimed += 1

    _seed_host_keys(conn, user_id)
    _relocate_artifacts(conn, user_id)
    if claimed:
        log.warning("Assigned legacy rows to the first verified account %s.", user_id)


def _ensure_profile(conn: sqlite3.Connection, user_id: int) -> None:
    row = conn.execute("SELECT 1 FROM profiles WHERE user_id = ?", (user_id,)).fetchone()
    if row is None:
        from app.db import dumps
        from app.profile.schema import empty_profile

        conn.execute(
            "INSERT INTO profiles (user_id, data_json, updated_at) VALUES (?, ?, ?)",
            (user_id, dumps(empty_profile().model_dump()), utcnow()),
        )


def _seed_host_keys(conn: sqlite3.Connection, user_id: int) -> None:
    settings = get_settings()
    row = conn.execute("SELECT user_id FROM user_llm WHERE user_id = ?", (user_id,)).fetchone()
    if row is not None:
        return
    groq = settings.groq_api_key.strip()
    gemini = settings.gemini_api_key.strip()
    conn.execute(
        """
        INSERT INTO user_llm (user_id, groq_key_enc, gemini_key_enc, groq_model, gemini_model, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            user_id,
            encrypt_secret(groq) if groq else None,
            encrypt_secret(gemini) if gemini else None,
            settings.groq_model,
            settings.gemini_model,
            utcnow(),
        ),
    )


def _relocate_artifacts(conn: sqlite3.Connection, user_id: int) -> None:
    root = data_root()
    dest_root = user_root(user_id)
    dest_root.mkdir(parents=True, exist_ok=True)

    tailor_src = root / "tailors"
    tailor_dst = dest_root / "tailors"
    if tailor_src.is_dir():
        tailor_dst.mkdir(parents=True, exist_ok=True)
        for item in tailor_src.iterdir():
            target = tailor_dst / item.name
            if not target.exists():
                shutil.move(str(item), str(target))

    apply_src = root / "applies"
    apply_dst = dest_root / "applies"
    if apply_src.is_dir():
        apply_dst.mkdir(parents=True, exist_ok=True)
        for item in apply_src.iterdir():
            target = apply_dst / item.name
            if not target.exists():
                shutil.move(str(item), str(target))

    for row in conn.execute(
        "SELECT id, pdf_path FROM tailors WHERE user_id = ? AND pdf_path IS NOT NULL",
        (user_id,),
    ).fetchall():
        moved = _moved_path(row["pdf_path"], root, dest_root)
        if moved:
            conn.execute("UPDATE tailors SET pdf_path = ? WHERE id = ?", (moved, row["id"]))

    for row in conn.execute(
        "SELECT id, screenshot_path FROM applies WHERE user_id = ? AND screenshot_path IS NOT NULL",
        (user_id,),
    ).fetchall():
        moved = _moved_path(row["screenshot_path"], root, dest_root)
        if moved:
            conn.execute("UPDATE applies SET screenshot_path = ? WHERE id = ?", (moved, row["id"]))


def _moved_path(raw: str, root: Path, dest_root: Path) -> str | None:
    path = Path(raw)
    try:
        resolved = path.resolve()
    except OSError:
        return None
    for folder in ("tailors", "applies"):
        legacy = (root / folder).resolve()
        if resolved.is_relative_to(legacy):
            return str(dest_root / folder / resolved.relative_to(legacy))
    return None
