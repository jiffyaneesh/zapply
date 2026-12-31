"""HTTP for sign-up, sign-in, Google, sessions, and the signed-in account.

Errors stay generic where detail would reveal whether an account exists.
Mounted by app.main at /api.
API: /api/auth/*, /api/me/*.
Schema: users, sessions, auth_tokens, oauth_accounts.
User instruction: "For auth we will go with email/pass + verify, google auth."
"""

from __future__ import annotations

import logging
import shutil
from datetime import datetime, timedelta, timezone

from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field

from app.auth import claim, mailer, store
from app.auth.paths import user_root
from app.llm.router import reset_llm
from app.auth.security import (
    PASSWORD_MAX,
    PASSWORD_MIN,
    RESET_TTL,
    SESSION_TTL,
    VERIFY_TTL,
    hash_password_async,
    needs_rehash,
    normalize_email,
    password_problem,
    rate_limited,
    safe_next,
    token_digest,
    verify_password_async,
)
from app.config import get_settings
from app.db import get_db

log = logging.getLogger("zapply.auth")
router = APIRouter()

WINDOW_15M = timedelta(minutes=15)
WINDOW_1H = timedelta(hours=1)


class AuthError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status = status
        self.code = code
        self.message = message


def error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        {"code": code, "message": message},
        status_code=status,
        headers={"Cache-Control": "no-store"},
    )


BAD_LOGIN = (401, "bad_credentials", "Email or password is incorrect.")
TOO_MANY = (429, "rate_limited", "Too many attempts. Wait a few minutes and try again.")
UNAUTHENTICATED = (401, "unauthenticated", "Sign in to continue.")
ACCEPTED = {"ok": True}


class SignupIn(BaseModel):
    email: str = Field(max_length=320)
    password: str = Field(max_length=PASSWORD_MAX * 4)
    displayName: str = Field(default="", max_length=80)


class LoginIn(BaseModel):
    email: str = Field(max_length=320)
    password: str = Field(max_length=PASSWORD_MAX * 4)


class EmailIn(BaseModel):
    email: str = Field(max_length=320)


class TokenIn(BaseModel):
    token: str = Field(min_length=10, max_length=128)


class ResetIn(TokenIn):
    password: str = Field(max_length=PASSWORD_MAX * 4)


class ProfileIn(BaseModel):
    displayName: str = Field(min_length=0, max_length=80)


class PasswordChangeIn(BaseModel):
    currentPassword: str = Field(default="", max_length=PASSWORD_MAX * 4)
    newPassword: str = Field(max_length=PASSWORD_MAX * 4)


class DeleteAccountIn(BaseModel):
    confirmEmail: str = Field(max_length=320)
    password: str = Field(default="", max_length=PASSWORD_MAX * 4)


def client_ip(request: Request) -> str:
    settings = get_settings()
    hops = settings.trust_proxy_hops
    if hops > 0:
        xff = request.headers.get("x-forwarded-for", "")
        parts = [p.strip() for p in xff.split(",") if p.strip()]
        if parts:
            return parts[-min(hops, len(parts))]
    return request.client.host if request.client else "unknown"


def set_session_cookie(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        settings.session_cookie,
        token,
        max_age=int(SESSION_TTL.total_seconds()),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        settings.session_cookie,
        path="/",
        secure=settings.cookie_secure,
        httponly=True,
        samesite="lax",
    )


def user_out(conn, user: dict) -> dict:
    return {
        "id": user["id"],
        "email": user["email"],
        "emailVerified": user["email_verified_at"] is not None,
        "displayName": user["display_name"],
        "hasPassword": bool(user["password_hash"]),
        "providers": store.linked_providers(conn, user["id"]),
        "createdAt": user["created_at"],
    }


def _start_session(conn, request: Request, user_id: int) -> str:
    settings = get_settings()
    previous = request.cookies.get(settings.session_cookie)
    if previous:
        store.delete_session(conn, token_digest(previous))
    return store.create_session(conn, user_id, request.headers.get("user-agent", ""), client_ip(request))


class SessionContext:
    def __init__(self, user: dict, digest: str):
        self.user = user
        self.digest = digest

    @property
    def id(self) -> int:
        return int(self.user["id"])


def session_context(request: Request) -> SessionContext:
    settings = get_settings()
    token = request.cookies.get(settings.session_cookie, "")
    if not token:
        raise AuthError(*UNAUTHENTICATED)
    with get_db() as conn:
        found = store.session_user(conn, token)
    if found is None:
        raise AuthError(*UNAUTHENTICATED)
    return SessionContext(*found)


def _google_client():
    settings = get_settings()
    oauth = OAuth()
    oauth.register(
        "google",
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret,
        server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
        client_kwargs={"scope": "openid email profile", "code_challenge_method": "S256"},
    )
    return oauth.google


def _callback_url() -> str:
    return f"{get_settings().zapply_public_url.rstrip('/')}/api/auth/google/callback"


@router.get("/auth/config")
def auth_config():
    settings = get_settings()
    return {
        "googleEnabled": settings.google_enabled,
        "hosted": settings.zapply_hosted,
        "passwordMin": PASSWORD_MIN,
        "passwordMax": PASSWORD_MAX,
    }


@router.post("/auth/signup", status_code=202)
async def signup(body: SignupIn, request: Request):
    email = normalize_email(body.email)
    if email is None:
        return error(422, "bad_email", "Enter a valid email address.")
    problem = password_problem(body.password, email)
    if problem:
        return error(422, "weak_password", problem)
    password_hash = await hash_password_async(body.password)
    if rate_limited(f"signup:ip:{client_ip(request)}", 10, WINDOW_1H):
        return error(*TOO_MANY)
    if rate_limited(f"signup:email:{email}", 3, WINDOW_1H):
        return ACCEPTED
    with get_db() as conn:
        existing = store.user_by_email(conn, email)
        if existing is not None:
            mailer.signup_exists(email)
            return ACCEPTED
        user = store.create_user(conn, email, password_hash, body.displayName.strip()[:80], verified=False)
        token = store.issue_token(conn, user["id"], "verify_email", VERIFY_TTL)
    mailer.verify_email(email, token)
    return ACCEPTED


@router.post("/auth/verify")
async def verify(body: TokenIn, request: Request):
    if rate_limited(f"verify:ip:{client_ip(request)}", 30, WINDOW_15M):
        return error(*TOO_MANY)
    with get_db() as conn:
        user_id = store.consume_token(conn, body.token, "verify_email")
        if user_id is None:
            return error(400, "bad_token", "This link is invalid or expired. Request a new one.")
        store.mark_verified(conn, user_id)
        claim.claim_legacy(conn, user_id)
        token = _start_session(conn, request, user_id)
        user = store.user_by_id(conn, user_id)
        assert user is not None
        out = user_out(conn, user)
    response = JSONResponse(out, headers={"Cache-Control": "no-store"})
    set_session_cookie(response, token)
    return response


@router.post("/auth/resend-verification", status_code=202)
async def resend_verification(body: EmailIn, request: Request):
    email = normalize_email(body.email)
    if email is None:
        return ACCEPTED
    if rate_limited(f"resend:ip:{client_ip(request)}", 10, WINDOW_1H):
        return error(*TOO_MANY)
    if rate_limited(f"resend:email:{email}", 3, WINDOW_1H):
        return ACCEPTED
    with get_db() as conn:
        user = store.user_by_email(conn, email)
        if user is None or user["email_verified_at"] is not None:
            return ACCEPTED
        token = store.issue_token(conn, user["id"], "verify_email", VERIFY_TTL)
    mailer.verify_email(email, token)
    return ACCEPTED


@router.post("/auth/login")
async def login(body: LoginIn, request: Request):
    email = normalize_email(body.email) or ""
    limited_ip = rate_limited(f"login:ip:{client_ip(request)}", 30, WINDOW_15M)
    limited_email = bool(email) and rate_limited(f"login:email:{email}", 10, WINDOW_15M)
    if limited_ip or limited_email:
        return error(*TOO_MANY)
    with get_db() as conn:
        user = store.user_by_email(conn, email) if email else None
    stored = user["password_hash"] if user else None
    if not await verify_password_async(stored, body.password):
        return error(*BAD_LOGIN)
    assert user is not None
    if user["email_verified_at"] is None:
        return error(403, "email_unverified", "Confirm your email first. We can send a new link.")
    with get_db() as conn:
        if user["password_hash"] and needs_rehash(user["password_hash"]):
            store.set_password(conn, user["id"], await hash_password_async(body.password))
        claim.claim_legacy(conn, user["id"])
        token = _start_session(conn, request, user["id"])
        fresh = store.user_by_id(conn, user["id"])
        assert fresh is not None
        out = user_out(conn, fresh)
    response = JSONResponse(out, headers={"Cache-Control": "no-store"})
    set_session_cookie(response, token)
    return response


@router.post("/auth/logout", status_code=204)
def logout(request: Request):
    settings = get_settings()
    token = request.cookies.get(settings.session_cookie, "")
    response = Response(status_code=204)
    clear_session_cookie(response)
    if token:
        with get_db() as conn:
            store.delete_session(conn, token_digest(token))
    return response


@router.post("/auth/forgot", status_code=202)
async def forgot(body: EmailIn, request: Request):
    email = normalize_email(body.email)
    if email is None:
        return ACCEPTED
    if rate_limited(f"forgot:ip:{client_ip(request)}", 10, WINDOW_1H):
        return error(*TOO_MANY)
    if rate_limited(f"forgot:email:{email}", 3, WINDOW_1H):
        return ACCEPTED
    with get_db() as conn:
        user = store.user_by_email(conn, email)
        if user is None:
            return ACCEPTED
        token = store.issue_token(conn, user["id"], "reset_password", RESET_TTL)
    mailer.reset_password(email, token)
    return ACCEPTED


@router.post("/auth/reset", status_code=204)
async def reset(body: ResetIn, request: Request):
    if rate_limited(f"reset:ip:{client_ip(request)}", 20, WINDOW_15M):
        return error(*TOO_MANY)
    with get_db() as conn:
        user_id = store.peek_token(conn, body.token, "reset_password")
        user = store.user_by_id(conn, user_id) if user_id else None
    if user is None:
        return error(400, "bad_token", "This link is invalid or expired. Request a new one.")
    problem = password_problem(body.password, user["email"])
    if problem:
        return error(422, "weak_password", problem)
    password_hash = await hash_password_async(body.password)
    with get_db() as conn:
        if store.consume_token(conn, body.token, "reset_password") != user["id"]:
            return error(400, "bad_token", "This link is invalid or expired. Request a new one.")
        store.set_password(conn, user["id"], password_hash)
        store.mark_verified(conn, user["id"])
        store.delete_sessions(conn, user["id"])
        claim.claim_legacy(conn, user["id"])
    mailer.password_changed(user["email"])
    return Response(status_code=204)


@router.get("/auth/google/start")
async def google_start(request: Request, next: str = "/app"):
    settings = get_settings()
    public = settings.zapply_public_url.rstrip("/")
    if not settings.google_enabled:
        return RedirectResponse(f"{public}/login?error=google_disabled", status_code=303)
    request.session["auth_next"] = safe_next(next, "/app")
    try:
        return await _google_client().authorize_redirect(request, _callback_url())
    except Exception as exc:
        log.warning("Google sign-in could not start: %s", type(exc).__name__)
        return RedirectResponse(f"{public}/login?error=google", status_code=303)


def _claim_true(value) -> bool:
    return value is True or (isinstance(value, str) and value.lower() == "true")


def google_user(conn, subject: str, email: str, name: str) -> int:
    """Resolve a verified Google identity to a user id."""
    user = store.oauth_user(conn, "google", subject)
    if user is None:
        user = store.user_by_email(conn, email)
        if user is not None and user["email_verified_at"] is None:
            store.set_password(conn, user["id"], None)
            store.delete_sessions(conn, user["id"])
            log.warning("Google sign-in replaced an unverified password on %s.", user["id"])
        if user is None:
            user = store.create_user(conn, email, None, name[:80], verified=True)
        store.mark_verified(conn, user["id"])
        store.link_oauth(conn, "google", subject, user["id"], email)
    claim.claim_legacy(conn, user["id"])
    return int(user["id"])


@router.get("/auth/google/callback")
async def google_callback(request: Request):
    settings = get_settings()
    public = settings.zapply_public_url.rstrip("/")
    fail = RedirectResponse(f"{public}/login?error=google", status_code=303)
    if not settings.google_enabled:
        return fail
    next_path = safe_next(request.session.pop("auth_next", None), "/app")
    try:
        token = await _google_client().authorize_access_token(request)
    except OAuthError as exc:
        log.warning("Google sign-in failed: %s", exc.error)
        return fail
    except Exception as exc:
        log.warning("Google sign-in failed: %s", type(exc).__name__)
        return fail
    info = token.get("userinfo") or {}
    subject = str(info.get("sub") or "")
    email = normalize_email(str(info.get("email") or ""))
    if not subject or email is None or not _claim_true(info.get("email_verified")):
        log.warning("Google sign-in rejected: missing sub or unverified email.")
        return RedirectResponse(f"{public}/login?error=google_unverified", status_code=303)
    name = str(info.get("name") or "")[:80]
    with get_db() as conn:
        user_id = google_user(conn, subject, email, name)
        session_token = _start_session(conn, request, user_id)
    response = RedirectResponse(f"{public}{next_path}", status_code=303)
    set_session_cookie(response, session_token)
    return response


@router.get("/me")
def me(ctx: SessionContext = Depends(session_context)):
    with get_db() as conn:
        return JSONResponse(user_out(conn, ctx.user), headers={"Cache-Control": "no-store"})


@router.patch("/me")
def update_me(body: ProfileIn, ctx: SessionContext = Depends(session_context)):
    name = " ".join(body.displayName.split())[:80]
    with get_db() as conn:
        store.set_display_name(conn, ctx.id, name)
        user = store.user_by_id(conn, ctx.id)
        assert user is not None
        return user_out(conn, user)


@router.post("/me/password", status_code=204)
async def change_password(body: PasswordChangeIn, ctx: SessionContext = Depends(session_context)):
    if rate_limited(f"reauth:user:{ctx.id}", 10, WINDOW_15M):
        return error(*TOO_MANY)
    if ctx.user["password_hash"] and not await verify_password_async(
        ctx.user["password_hash"], body.currentPassword
    ):
        return error(403, "bad_password", "Current password is incorrect.")
    problem = password_problem(body.newPassword, ctx.user["email"])
    if problem:
        return error(422, "weak_password", problem)
    password_hash = await hash_password_async(body.newPassword)
    with get_db() as conn:
        store.set_password(conn, ctx.id, password_hash)
        store.delete_sessions(conn, ctx.id, keep_digest=ctx.digest)
    mailer.password_changed(ctx.user["email"])
    return Response(status_code=204)


@router.get("/me/sessions")
def my_sessions(ctx: SessionContext = Depends(session_context)):
    with get_db() as conn:
        rows = store.list_sessions(conn, ctx.id)
    return [
        {
            "id": store.session_public_id(row["token_hash"]),
            "current": row["token_hash"] == ctx.digest,
            "createdAt": row["created_at"],
            "lastSeenAt": row["last_seen_at"],
            "userAgent": row["user_agent"],
            "ip": row["ip"],
        }
        for row in rows
    ]


@router.delete("/me/sessions/{public_id}", status_code=204)
def revoke_session(public_id: str, ctx: SessionContext = Depends(session_context)):
    if public_id == store.session_public_id(ctx.digest):
        return error(400, "current_session", "Use sign out to end this session.")
    with get_db() as conn:
        removed = store.delete_session_by_public_id(conn, ctx.id, public_id)
    if not removed:
        return error(404, "not_found", "Session not found.")
    return Response(status_code=204)


@router.post("/me/sessions/revoke-others")
def revoke_other_sessions(ctx: SessionContext = Depends(session_context)):
    with get_db() as conn:
        removed = store.delete_sessions(conn, ctx.id, keep_digest=ctx.digest)
    return {"revoked": removed}


@router.delete("/me", status_code=204)
async def delete_me(body: DeleteAccountIn, request: Request, ctx: SessionContext = Depends(session_context)):
    if normalize_email(body.confirmEmail) != ctx.user["email"]:
        return error(400, "confirm_mismatch", "Type your account email exactly to confirm.")
    if ctx.user["password_hash"]:
        if rate_limited(f"reauth:user:{ctx.id}", 10, WINDOW_15M):
            return error(*TOO_MANY)
        if not await verify_password_async(ctx.user["password_hash"], body.password):
            return error(403, "bad_password", "Password is incorrect.")
    else:
        with get_db() as conn:
            row = conn.execute(
                "SELECT created_at FROM sessions WHERE token_hash = ?", (ctx.digest,)
            ).fetchone()
        if row is None:
            return error(403, "reauth_required", "Sign in again with Google, then delete within 15 minutes.")
        created = datetime.fromisoformat(row["created_at"])
        if created < datetime.now(timezone.utc) - timedelta(minutes=15):
            return error(403, "reauth_required", "Sign in again with Google, then delete within 15 minutes.")
    user_id = ctx.id
    registry = getattr(request.app.state, "batch_registry", None)
    if registry is not None:
        await registry.for_user(user_id).cancel()
    reset_llm()
    with get_db() as conn:
        store.delete_user(conn, user_id)
    artifact_root = user_root(user_id)
    if artifact_root.exists():
        try:
            shutil.rmtree(artifact_root)
        except OSError:
            log.warning("Account %s deleted, but its files could not be removed.", user_id)
    log.warning("Account %s deleted by its owner.", user_id)
    response = Response(status_code=204)
    clear_session_cookie(response)
    return response
