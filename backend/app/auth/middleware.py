"""Attach the signed-in user to the request and reject anonymous domain calls.

Callers: app.main.
Public: /api/health, /api/auth/*.
API: every other /api route returns 401 without a live session.
User instruction: "For auth we will go with email/pass + verify, google auth."
"""

from __future__ import annotations

from starlette.requests import Request
from starlette.responses import JSONResponse

from app.auth import store
from app.auth.context import reset_user_id, set_user_id
from app.config import get_settings
from app.db import get_db

_PUBLIC_PREFIXES = ("/api/auth/",)
_PUBLIC_EXACT = {"/api/health", "/api/auth/config"}


def _is_public(path: str) -> bool:
    if path in _PUBLIC_EXACT or path.rstrip("/") in _PUBLIC_EXACT:
        return True
    return any(path.startswith(prefix) for prefix in _PUBLIC_PREFIXES)


class UserContextMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request = Request(scope, receive)
        path = request.url.path
        user_id = None
        if path.startswith("/api/"):
            settings = get_settings()
            token = request.cookies.get(settings.session_cookie, "")
            if token:
                with get_db() as conn:
                    found = store.session_user(conn, token)
                if found is not None:
                    user_id = int(found[0]["id"])
            if user_id is None and not _is_public(path) and request.method != "OPTIONS":
                response = JSONResponse(
                    {"code": "unauthenticated", "message": "Sign in to continue."},
                    status_code=401,
                    headers={"Cache-Control": "no-store"},
                )
                await response(scope, receive, send)
                return
        token_var = set_user_id(user_id)
        try:
            await self.app(scope, receive, send)
        finally:
            reset_user_id(token_var)
