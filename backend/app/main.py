"""FastAPI application entrypoint for Dot Duel."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import init_db
from app.routers import health, matches, rooms

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if settings.is_production:
        if settings.sqlalchemy_database_url.startswith("sqlite"):
            logger.warning(
                "APP_ENV=production but DATABASE_URL uses SQLite. Configure Render/Neon PostgreSQL for persistent records."
            )
        if not settings.cors_origin_regex.strip() and all(
            "localhost" in o or "127.0.0.1" in o for o in settings.cors_origin_list
        ):
            logger.warning(
                "APP_ENV=production but CORS_ORIGINS only allows localhost. Set your Vercel domain in CORS_ORIGINS."
            )
    init_db()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Dot Duel API",
        description="Authoritative backend for Dot Duel — Multiplayer Dots & Boxes.",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=settings.cors_origin_regex.strip() or None,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )

    @app.get("/", tags=["health"])
    def root() -> dict[str, str]:
        return {
            "service": "dot-duel-api",
            "status": "ok",
            "health": "/api/health",
        }

    app.include_router(health.router)
    app.include_router(rooms.router)
    app.include_router(matches.router)
    return app


app = create_app()
