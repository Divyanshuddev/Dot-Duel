"""Environment-driven application settings for Dot Duel."""

from __future__ import annotations

import re
from functools import lru_cache
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic_settings import BaseSettings, SettingsConfigDict


def normalize_database_url(raw_url: str) -> str:
    """Normalize Neon/Render Postgres URLs for SQLAlchemy 2 + psycopg3."""
    url = raw_url.strip()
    if not url:
        return url
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]

    # Ensure SSL for Neon endpoints if sslmode was omitted from the URL
    if url.startswith("postgresql+psycopg://"):
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        if host.endswith(".neon.tech"):
            query = dict(parse_qsl(parts.query, keep_blank_values=True))
            if "sslmode" not in query:
                query["sslmode"] = "require"
                url = urlunsplit(parts._replace(query=urlencode(query)))
    return url


def is_pooled_postgres_url(url: str) -> bool:
    """Detect PgBouncer/Neon pooled endpoints (`-pooler` hostname suffix)."""
    if not url.startswith("postgresql"):
        return False
    host = (urlsplit(url).hostname or "").lower()
    return "-pooler" in host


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
    # Pooled URL for application query traffic (Neon `-pooler` hostname)
    database_url: str = "sqlite:///./dot_duel.db"
    # Optional direct/unpooled URL for schema DDL / migrations (Neon `DATABASE_URL_UNPOOLED`)
    database_url_unpooled: str = ""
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
    def sqlalchemy_migration_url(self) -> str:
        raw = self.database_url_unpooled.strip() or self.database_url
        return normalize_database_url(raw)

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
