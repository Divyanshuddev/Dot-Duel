"""SQLAlchemy database engine and session lifecycle."""

from __future__ import annotations

import logging
import time
from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Declarative base for ORM models."""


def _build_engine():
    settings = get_settings()
    url = settings.sqlalchemy_database_url
    connect_args: dict[str, object] = {}
    engine_kwargs: dict[str, object] = {"pool_pre_ping": True}

    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    else:
        engine_kwargs["pool_size"] = 5
        engine_kwargs["max_overflow"] = 10
        engine_kwargs["pool_recycle"] = 300

    return create_engine(url, connect_args=connect_args, **engine_kwargs)


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db() -> None:
    """Create tables if they do not yet exist (retries briefly on Postgres boot)."""
    from app import models  # noqa: F401

    is_sqlite = get_settings().sqlalchemy_database_url.startswith("sqlite")
    max_attempts = 1 if is_sqlite else 4

    for attempt in range(1, max_attempts + 1):
        try:
            Base.metadata.create_all(bind=engine)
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


def get_db() -> Generator[Session, None, None]:
    """Yield a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
