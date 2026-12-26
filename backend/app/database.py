"""SQLAlchemy database engine and session lifecycle (Neon Lakebase Postgres ready)."""

from __future__ import annotations

import logging
import time
from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings, is_pooled_postgres_url

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Declarative base for ORM models."""


def _make_engine(url: str, *, pool_size: int = 5, max_overflow: int = 10):
    connect_args: dict[str, object] = {}
    engine_kwargs: dict[str, object] = {"pool_pre_ping": True}

    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    else:
        engine_kwargs["pool_size"] = pool_size
        engine_kwargs["max_overflow"] = max_overflow
        engine_kwargs["pool_recycle"] = 300
        # Disable psycopg3 server-side prepared statements on PgBouncer/Neon pooled URLs
        if is_pooled_postgres_url(url):
            connect_args["prepare_threshold"] = None

    return create_engine(url, connect_args=connect_args, **engine_kwargs)


def _build_runtime_engine():
    return _make_engine(get_settings().sqlalchemy_database_url)


engine = _build_runtime_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db() -> None:
    """Create tables if they do not yet exist using the direct (unpooled) URL when set."""
    from app import models  # noqa: F401

    settings = get_settings()
    migration_url = settings.sqlalchemy_migration_url
    is_sqlite = migration_url.startswith("sqlite")
    max_attempts = 1 if is_sqlite else 4

    use_separate_ddl_engine = migration_url != settings.sqlalchemy_database_url
    ddl_engine = (
        _make_engine(migration_url, pool_size=1, max_overflow=0)
        if use_separate_ddl_engine
        else engine
    )

    try:
        for attempt in range(1, max_attempts + 1):
            try:
                Base.metadata.create_all(bind=ddl_engine)
                return
            except OperationalError:
                if attempt == max_attempts:
                    raise
                wait_sec = 2 * attempt
                logger.warning(
                    "Database not ready yet (attempt %d/%d); retrying in %ds...",
                    attempt,
                    max_attempts,
                    wait_sec,
                )
                time.sleep(wait_sec)
    finally:
        if use_separate_ddl_engine:
            ddl_engine.dispose()


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
