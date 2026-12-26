"""Shared database persistence helpers for completed matches and leaderboards."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import MatchRecord, PlayerStat


def _normalize_player_key(name: str) -> str:
    return " ".join(name.strip().lower().split())[:40]


def _update_player_stat(
    db: Session,
    *,
    display_name: str,
    mode: str,
    outcome: str,  # "win" | "loss" | "draw"
    boxes_captured: int,
    now: datetime,
) -> None:
    key = _normalize_player_key(display_name)
    if not key:
        return

    # Skip generic "Computer (...)" bot entries on player leaderboard only if desired?
    # Keep track of human players and allow AI stats to be distinct by excluding bots from ranking queries.
    stat = db.query(PlayerStat).filter(PlayerStat.player_name_key == key).first()
    if stat is None:
        stat = PlayerStat(
            player_name_key=key,
            display_name=display_name[:40],
            games_played=0,
            wins=0,
            losses=0,
            draws=0,
            boxes_captured=0,
            online_games=0,
            online_wins=0,
            ai_games=0,
            ai_wins=0,
            win_streak=0,
            best_streak=0,
            last_played_at=now,
        )
        db.add(stat)
    else:
        stat.display_name = display_name[:40]

    stat.games_played += 1
    stat.boxes_captured += max(0, boxes_captured)
    stat.last_played_at = now

    if mode == "online":
        stat.online_games += 1
    elif mode == "ai":
        stat.ai_games += 1

    if outcome == "win":
        stat.wins += 1
        stat.win_streak += 1
        if stat.win_streak > stat.best_streak:
            stat.best_streak = stat.win_streak
        if mode == "online":
            stat.online_wins += 1
        elif mode == "ai":
            stat.ai_wins += 1
    elif outcome == "loss":
        stat.losses += 1
        stat.win_streak = 0
    else:
        stat.draws += 1
        stat.win_streak = 0


def persist_completed_match(
    db: Session,
    *,
    mode: str,
    board_size: int,
    player1_name: str,
    player2_name: str,
    player1_color: str,
    player2_color: str,
    player1_score: int,
    player2_score: int,
    duration_seconds: int,
    moves: list[dict[str, object]],
    room_code: str | None = None,
    ai_difficulty: str | None = None,
    match_id: str | None = None,
) -> MatchRecord:
    """Save a finished match and update aggregated player stats atomically."""
    now = datetime.now(timezone.utc)
    total_boxes = (board_size - 1) ** 2
    total_lines = 2 * board_size * (board_size - 1)

    if player1_score > player2_score:
        winner = 1
        winner_name: str | None = player1_name
        p1_outcome, p2_outcome = "win", "loss"
    elif player2_score > player1_score:
        winner = 2
        winner_name = player2_name
        p1_outcome, p2_outcome = "loss", "win"
    else:
        winner = 0
        winner_name = None
        p1_outcome, p2_outcome = "draw", "draw"

    record = MatchRecord(
        id=match_id or str(uuid.uuid4()),
        room_code=room_code,
        mode=mode,
        ai_difficulty=ai_difficulty,
        board_size=board_size,
        total_boxes=total_boxes,
        total_lines=total_lines,
        player1_name=player1_name[:40],
        player2_name=player2_name[:40],
        player1_color=player1_color[:16],
        player2_color=player2_color[:16],
        player1_score=player1_score,
        player2_score=player2_score,
        winner=winner,
        winner_name=winner_name,
        total_moves=len(moves),
        duration_seconds=max(0, duration_seconds),
        moves_json=json.dumps(moves, separators=(",", ":")),
        created_at=now,
    )
    db.add(record)

    _update_player_stat(
        db,
        display_name=player1_name,
        mode=mode,
        outcome=p1_outcome,
        boxes_captured=player1_score,
        now=now,
    )
    # Only record Player 2 stats for human opponents (skip computer bot name)
    if mode != "ai":
        _update_player_stat(
            db,
            display_name=player2_name,
            mode=mode,
            outcome=p2_outcome,
            boxes_captured=player2_score,
            now=now,
        )

    db.commit()
    db.refresh(record)
    return record
