"""Persistent ORM models for match records and player leaderboards."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class MatchRecord(Base):
    """Completed game persisted for match history and move-by-move replay."""

    __tablename__ = "matches"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    room_code: Mapped[str | None] = mapped_column(String(12), nullable=True, index=True)
    mode: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    ai_difficulty: Mapped[str | None] = mapped_column(String(16), nullable=True)
    board_size: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    total_boxes: Mapped[int] = mapped_column(Integer, nullable=False)
    total_lines: Mapped[int] = mapped_column(Integer, nullable=False)
    player1_name: Mapped[str] = mapped_column(String(40), nullable=False)
    player2_name: Mapped[str] = mapped_column(String(40), nullable=False)
    player1_color: Mapped[str] = mapped_column(String(16), nullable=False)
    player2_color: Mapped[str] = mapped_column(String(16), nullable=False)
    player1_score: Mapped[int] = mapped_column(Integer, nullable=False)
    player2_score: Mapped[int] = mapped_column(Integer, nullable=False)
    winner: Mapped[int] = mapped_column(Integer, nullable=False)  # 0=draw, 1=p1, 2=p2
    winner_name: Mapped[str | None] = mapped_column(String(40), nullable=True)
    total_moves: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    moves_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, index=True
    )


class PlayerStat(Base):
    """Aggregated win/loss/draw and box statistics for the leaderboard."""

    __tablename__ = "player_stats"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    player_name_key: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(40), nullable=False)
    games_played: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    losses: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    draws: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    boxes_captured: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    online_games: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    online_wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ai_games: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ai_wins: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    win_streak: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    best_streak: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_played_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
