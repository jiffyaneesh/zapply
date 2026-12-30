"""Per-user artifact directories. Downloads must stay inside the caller's tree.

Callers: app.tailor.pdf, app.apply.runner, app.api.routes, app.auth.claim.
API: GET /api/tailors/{job_id}/pdf and GET /api/applies/{job_id}/screenshot.
Schema: tailors.pdf_path, applies.screenshot_path.
"""

from __future__ import annotations

from pathlib import Path

from app.auth.context import current_user_id
from app.config import get_settings


def data_root() -> Path:
    return get_settings().database_path.parent


def user_root(user_id: int | None = None) -> Path:
    uid = current_user_id() if user_id is None else user_id
    return data_root() / "users" / str(uid)


def tailor_dir(user_id: int | None = None) -> Path:
    path = user_root(user_id) / "tailors"
    path.mkdir(parents=True, exist_ok=True)
    return path


def apply_dir(job_id: int, user_id: int | None = None) -> Path:
    path = user_root(user_id) / "applies" / f"job_{job_id}"
    path.mkdir(parents=True, exist_ok=True)
    return path


def contained_file(path: Path, root: Path) -> Path | None:
    """Return the resolved path only when it stays inside root."""
    try:
        resolved = path.resolve()
        base = root.resolve()
    except OSError:
        return None
    if not resolved.is_relative_to(base):
        return None
    return resolved
