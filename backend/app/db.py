from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from app.config import get_settings

SCHEMA = """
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
  job_id INTEGER NOT NULL UNIQUE,
  score INTEGER NOT NULL,
  verdict TEXT NOT NULL,
  reasons_json TEXT NOT NULL,
  scored_at TEXT NOT NULL,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tailors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL UNIQUE,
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
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS applies (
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
  updated_at TEXT NOT NULL,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ai_traces (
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
  details_json TEXT NOT NULL,
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_company ON jobs(company);
CREATE INDEX IF NOT EXISTS idx_jobs_ats ON jobs(ats);
CREATE INDEX IF NOT EXISTS idx_matches_score ON matches(score DESC);
CREATE INDEX IF NOT EXISTS idx_tailors_status ON tailors(status);
CREATE INDEX IF NOT EXISTS idx_applies_status ON applies(status);
CREATE INDEX IF NOT EXISTS idx_ai_traces_created ON ai_traces(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_traces_job ON ai_traces(job_id, created_at DESC);
"""


def _ensure_migrations(conn: sqlite3.Connection) -> None:
    """Additively migrate existing SQLite databases created before new columns existed."""
    cols = {row["name"] for row in conn.execute("PRAGMA table_info(tailors)").fetchall()}
    additions = [
        ("cover_letter_needed", "INTEGER DEFAULT 1"),
        ("cover_letter_rationale", "TEXT DEFAULT ''"),
        ("decisions_json", "TEXT DEFAULT '[]'"),
        ("style_snapshot_json", "TEXT DEFAULT '{}'"),
    ]
    for name, col_def in additions:
        if name not in cols:
            conn.execute(f"ALTER TABLE tailors ADD COLUMN {name} {col_def}")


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
