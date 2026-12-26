"""Environment-driven application settings for Dot Duel."""

from __future__ import annotations

import re
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


def normalize_database_url(raw_url: str) -> str:
    """Normalize Render/Neon Postgres URLs for SQLAlchemy 2 + psycopg3."""
    url = raw_url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def _normalize_origin(origin: str) -> str:
    return origin.strip().rstrip("/")


class Settings(BaseSettings):
    """Runtime settings read from environment variables or backend/.env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    database_url: str = "sqlite:///./dot_duel.db"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    cors_origin_regex: str = ""
    room_reconnect_grace_seconds: int = 120
    room_ttl_minutes: int = 180

    @property
    def is_production(self) -> bool:
        return self.app_env.strip().lower() == "production"

    @property
    def sqlalchemy_database_url(self) -> str:
        return normalize_database_url(self.database_url)

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [
            normalized
            for origin in self.cors_origins.split(",")
            if (normalized := _normalize_origin(origin))
        ]
        return origins or ["http://localhost:3000"]

    @property
    def compiled_cors_regex(self) -> re.Pattern[str] | None:
        raw = self.cors_origin_regex.strip()
        if not raw:
            return None
        return re.compile(raw)

    def is_origin_allowed(self, origin: str | None) -> bool:
        """Check whether a browser Origin header is permitted for WebSockets."""
        if not origin:
            # Allow non-browser clients (CLI checks, automated tests, health probes)
            return True
        normalized = _normalize_origin(origin)
        if "*" in self.cors_origin_list or normalized in self.cors_origin_list:
            return True
        pattern = self.compiled_cors_regex
        if pattern is not None and pattern.fullmatch(normalized):
            return True
        return False


@lru_cache
def get_settings() -> Settings:
    return Settings()
