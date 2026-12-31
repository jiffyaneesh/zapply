from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from app.config import get_settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  email_verified_at TEXT,
  password_hash TEXT,
  display_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, subject),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  purpose TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rate_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bucket TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_llm (
  user_id INTEGER PRIMARY KEY,
  groq_key_enc TEXT,
  gemini_key_enc TEXT,
  groq_model TEXT NOT NULL,
  gemini_model TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  ats TEXT NOT NULL,
  board_token TEXT NOT NULL,
  UNIQUE(ats, board_token)
);

CREATE TABLE IF NOT EXISTS jobs (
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

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  job_id INTEGER NOT NULL,
  score INTEGER NOT NULL,
  verdict TEXT NOT NULL,
  reasons_json TEXT NOT NULL,
  scored_at TEXT NOT NULL,
  UNIQUE(user_id, job_id),
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  job_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tailors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  job_id INTEGER NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  original_json TEXT NOT NULL,
  tailored_json TEXT NOT NULL,
  cover_letter TEXT,
  cover_letter_needed INTEGER DEFAULT 1,
  cover_letter_rationale TEXT DEFAULT '',
  decisions_json TEXT DEFAULT '[]',
  style_snapshot_json TEXT DEFAULT '{}',
  diff_json TEXT NOT NULL,
  honesty_json TEXT NOT NULL,
  pdf_path TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, job_id),
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS applies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  job_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  filled_json TEXT NOT NULL,
  missing_json TEXT NOT NULL,
  screenshot_path TEXT,
  approval_code TEXT,
  error TEXT,
  apply_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, job_id),
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ai_traces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  created_at TEXT NOT NULL,
  job_id INTEGER,
  stage TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT DEFAULT '',
  latency_ms INTEGER DEFAULT 0,
  status TEXT NOT NULL,
  summary TEXT NOT NULL,
  rationale TEXT DEFAULT '',
  details_json TEXT NOT NULL,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

"""

# Indexes run after migrations. A pre-accounts matches table has no user_id,
# and CREATE TABLE IF NOT EXISTS does not add that column.
INDEXES = """
CREATE INDEX IF NOT EXISTS idx_jobs_company ON jobs(company);
CREATE INDEX IF NOT EXISTS idx_jobs_ats ON jobs(ats);
CREATE INDEX IF NOT EXISTS idx_matches_score ON matches(score DESC);
CREATE INDEX IF NOT EXISTS idx_matches_user ON matches(user_id, job_id);
CREATE INDEX IF NOT EXISTS idx_tailors_status ON tailors(status);
CREATE INDEX IF NOT EXISTS idx_applies_status ON applies(status);
CREATE INDEX IF NOT EXISTS idx_ai_traces_created ON ai_traces(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_traces_job ON ai_traces(job_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_rate_events_bucket ON rate_events(bucket, at);
"""


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {row["name"] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}


def _ensure_migrations(conn: sqlite3.Connection) -> None:
    """Additively migrate existing SQLite databases created before new columns existed."""
    tables = {
        row["name"] for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    }
    if "tailors" in tables:
        cols = _columns(conn, "tailors")
        additions = [
            ("cover_letter_needed", "INTEGER DEFAULT 1"),
            ("cover_letter_rationale", "TEXT DEFAULT ''"),
            ("decisions_json", "TEXT DEFAULT '[]'"),
            ("style_snapshot_json", "TEXT DEFAULT '{}'"),
        ]
        for name, col_def in additions:
            if name not in cols:
                conn.execute(f"ALTER TABLE tailors ADD COLUMN {name} {col_def}")
    _migrate_owned_tables(conn)


def _migrate_owned_tables(conn: sqlite3.Connection) -> None:
    """Rebuild pre-accounts tables so each personal row carries a user_id."""
    tables = {
        row["name"] for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    }
    rebuilds = {
        "matches": """
            CREATE TABLE matches_new (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              user_id INTEGER,
              job_id INTEGER NOT NULL,
              score INTEGER NOT NULL,
              verdict TEXT NOT NULL,
              reasons_json TEXT NOT NULL,
              scored_at TEXT NOT NULL,
              UNIQUE(user_id, job_id),
              FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
            )
        """,
        "tailors": """
            CREATE TABLE tailors_new (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              user_id INTEGER,
              job_id INTEGER NOT NULL,
              mode TEXT NOT NULL,
              status TEXT NOT NULL,
              original_json TEXT NOT NULL,
              tailored_json TEXT NOT NULL,
              cover_letter TEXT,
              cover_letter_needed INTEGER DEFAULT 1,
              cover_letter_rationale TEXT DEFAULT '',
              decisions_json TEXT DEFAULT '[]',
              style_snapshot_json TEXT DEFAULT '{}',
              diff_json TEXT NOT NULL,
              honesty_json TEXT NOT NULL,
              pdf_path TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              UNIQUE(user_id, job_id),
              FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
            )
        """,
        "applies": """
            CREATE TABLE applies_new (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              user_id INTEGER,
              job_id INTEGER NOT NULL,
              status TEXT NOT NULL,
              filled_json TEXT NOT NULL,
              missing_json TEXT NOT NULL,
              screenshot_path TEXT,
              approval_code TEXT,
              error TEXT,
              apply_url TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              UNIQUE(user_id, job_id),
              FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
            )
        """,
    }
    copy_cols = {
        "matches": "id, job_id, score, verdict, reasons_json, scored_at",
        "tailors": (
            "id, job_id, mode, status, original_json, tailored_json, cover_letter, "
            "cover_letter_needed, cover_letter_rationale, decisions_json, style_snapshot_json, "
            "diff_json, honesty_json, pdf_path, created_at, updated_at"
        ),
        "applies": (
            "id, job_id, status, filled_json, missing_json, screenshot_path, approval_code, "
            "error, apply_url, created_at, updated_at"
        ),
    }
    conn.execute("PRAGMA foreign_keys = OFF")
    try:
        for table, create_sql in rebuilds.items():
            if table not in tables or "user_id" in _columns(conn, table):
                continue
            conn.execute(f"DROP TABLE IF EXISTS {table}_new")
            conn.execute(create_sql)
            cols = copy_cols[table]
            conn.execute(
                f"INSERT INTO {table}_new (user_id, {cols}) SELECT NULL, {cols} FROM {table}"
            )
            conn.execute(f"DROP TABLE {table}")
            conn.execute(f"ALTER TABLE {table}_new RENAME TO {table}")
        if "applications" in tables and "user_id" not in _columns(conn, "applications"):
            conn.execute("ALTER TABLE applications ADD COLUMN user_id INTEGER")
        if "ai_traces" in tables and "user_id" not in _columns(conn, "ai_traces"):
            conn.execute("ALTER TABLE ai_traces ADD COLUMN user_id INTEGER")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_matches_score ON matches(score DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_matches_user ON matches(user_id, job_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_tailors_status ON tailors(status)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_applies_status ON applies(status)")
    finally:
        conn.execute("PRAGMA foreign_keys = ON")


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect(db_path: Path | None = None) -> sqlite3.Connection:
    settings = get_settings()
    path = Path(db_path or settings.database_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db(conn: sqlite3.Connection | None = None) -> None:
    own = conn is None
    conn = conn or connect()
    try:
        conn.executescript(SCHEMA)
        _ensure_migrations(conn)
        conn.executescript(INDEXES)
        conn.commit()
    finally:
        if own:
            conn.close()


@contextmanager
def get_db() -> Iterator[sqlite3.Connection]:
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return dict(row)


def dumps(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False)


def loads(s: str | None, default: Any = None) -> Any:
    if not s:
        return default
    return json.loads(s)
