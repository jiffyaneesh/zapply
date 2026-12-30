from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.sessions import SessionMiddleware

from app.api.routes import router
from app.apply.batch import BatchRegistry
from app.auth.context import MissingUser
from app.auth.mailer import drain
from app.auth.middleware import UserContextMiddleware
from app.auth.routes import AuthError, error, router as auth_router
from app.auth.security import HttpHardening, OriginGuard
from app.config import get_settings
from app.db import init_db
from app.discover.crawl import seed_companies


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    try:
        seed_companies()
    except FileNotFoundError:
        pass
    settings = get_settings()
    app.state.batch_registry = BatchRegistry(
        delay_s=settings.batch_delay_s,
        max_consecutive_failures=settings.batch_max_consecutive_failures,
    )
    try:
        yield
    finally:
        await app.state.batch_registry.cancel_all()
        await drain()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Zapply", version="0.1.0", lifespan=lifespan)

    @app.exception_handler(AuthError)
    async def auth_error(_request: Request, exc: AuthError) -> JSONResponse:
        return error(exc.status, exc.code, exc.message)

    @app.exception_handler(MissingUser)
    async def missing_user(_request: Request, _exc: MissingUser) -> JSONResponse:
        return error(401, "unauthenticated", "Sign in to continue.")

    # Last added runs first. CORS stays outermost so preflight is answered
    # before origin and session checks.
    app.add_middleware(UserContextMiddleware)
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.resolved_secret,
        session_cookie="zapply_oauth",
        same_site="lax",
        https_only=settings.cookie_secure,
        max_age=600,
    )
    app.add_middleware(OriginGuard, allowed_origins=tuple(settings.cors_origin_list))
    app.add_middleware(HttpHardening, hsts=settings.cookie_secure)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Zapply-Csrf"],
    )
    app.include_router(auth_router, prefix="/api")
    app.include_router(router, prefix="/api")
    return app


app = create_app()


def run() -> None:
    import uvicorn

    settings = get_settings()
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=True)


if __name__ == "__main__":
    run()
