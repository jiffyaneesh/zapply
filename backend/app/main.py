from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.apply.batch import BatchRunner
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
    app.state.batch_runner = BatchRunner(
        delay_s=settings.batch_delay_s,
        max_consecutive_failures=settings.batch_max_consecutive_failures,
    )
    try:
        yield
    finally:
        await app.state.batch_runner.cancel()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Zapply", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(router, prefix="/api")
    return app


app = create_app()


def run() -> None:
    import uvicorn

    settings = get_settings()
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=True)


if __name__ == "__main__":
    run()
