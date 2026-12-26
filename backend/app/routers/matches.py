"""Match history, replay records, player stats, and leaderboard API routes."""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import MatchRecord, PlayerStat
from app.persistence import persist_completed_match
from app.schemas import (
    CreateMatchRequest,
    GlobalStatsResponse,
    LeaderboardEntryResponse,
    MatchDetailResponse,
    MatchSummaryResponse,
)

router = APIRouter(prefix="/api", tags=["matches"])


@router.post("/matches", response_model=MatchSummaryResponse, status_code=201)
def create_match(payload: CreateMatchRequest, db: Session = Depends(get_db)) -> MatchSummaryResponse:
    total_boxes = (payload.board_size - 1) ** 2
    if payload.player1_score + payload.player2_score > total_boxes:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "invalid_score",
                "message": "Combined player scores cannot exceed total board squares.",
            },
        )
    moves_dicts = [m.model_dump(exclude_none=True) for m in payload.moves]
    record = persist_completed_match(
        db,
        mode=payload.mode,
        board_size=payload.board_size,
        player1_name=payload.player1_name,
        player2_name=payload.player2_name,
        player1_color=payload.player1_color,
        player2_color=payload.player2_color,
        player1_score=payload.player1_score,
        player2_score=payload.player2_score,
        duration_seconds=payload.duration_seconds,
        moves=moves_dicts,
        room_code=payload.room_code,
        ai_difficulty=payload.ai_difficulty,
    )
    return MatchSummaryResponse.model_validate(record)


@router.get("/matches", response_model=list[MatchSummaryResponse])
def list_matches(
    mode: str | None = Query(default=None),
    board_size: int | None = Query(default=None, ge=3, le=30),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[MatchSummaryResponse]:
    query = db.query(MatchRecord)
    if mode in ("local", "ai", "online"):
        query = query.filter(MatchRecord.mode == mode)
    if board_size is not None:
        query = query.filter(MatchRecord.board_size == board_size)

    rows = query.order_by(desc(MatchRecord.created_at)).offset(offset).limit(limit).all()
    return [MatchSummaryResponse.model_validate(r) for r in rows]


@router.get("/matches/{match_id}", response_model=MatchDetailResponse)
def get_match_detail(match_id: str, db: Session = Depends(get_db)) -> MatchDetailResponse:
    record = db.query(MatchRecord).filter(MatchRecord.id == match_id).first()
    if record is None:
        raise HTTPException(status_code=404, detail={"code": "match_not_found", "message": "Match not found."})
    try:
        moves = json.loads(record.moves_json)
    except json.JSONDecodeError:
        moves = []

    base = MatchSummaryResponse.model_validate(record).model_dump()
    return MatchDetailResponse(**base, moves=moves)


@router.get("/leaderboard", response_model=list[LeaderboardEntryResponse])
def get_leaderboard(
    mode: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
) -> list[LeaderboardEntryResponse]:
    query = db.query(PlayerStat)
    if mode == "online":
        query = query.filter(PlayerStat.online_games > 0).order_by(
            desc(PlayerStat.online_wins),
            desc(PlayerStat.boxes_captured),
            desc(PlayerStat.best_streak),
        )
    elif mode == "ai":
        query = query.filter(PlayerStat.ai_games > 0).order_by(
            desc(PlayerStat.ai_wins),
            desc(PlayerStat.boxes_captured),
            desc(PlayerStat.best_streak),
        )
    else:
        query = query.order_by(
            desc(PlayerStat.wins),
            desc(PlayerStat.boxes_captured),
            desc(PlayerStat.best_streak),
        )

    rows = query.limit(limit).all()
    result: list[LeaderboardEntryResponse] = []
    for idx, row in enumerate(rows, start=1):
        win_rate = round((row.wins / row.games_played) * 100, 1) if row.games_played > 0 else 0.0
        result.append(
            LeaderboardEntryResponse(
                rank=idx,
                display_name=row.display_name,
                games_played=row.games_played,
                wins=row.wins,
                losses=row.losses,
                draws=row.draws,
                win_rate=win_rate,
                boxes_captured=row.boxes_captured,
                online_wins=row.online_wins,
                online_games=row.online_games,
                ai_wins=row.ai_wins,
                ai_games=row.ai_games,
                best_streak=row.best_streak,
                last_played_at=row.last_played_at,
            )
        )
    return result


@router.get("/stats", response_model=GlobalStatsResponse)
def get_global_stats(db: Session = Depends(get_db)) -> GlobalStatsResponse:
    total_matches = db.query(func.count(MatchRecord.id)).scalar() or 0
    total_boxes = db.query(func.coalesce(func.sum(MatchRecord.total_boxes), 0)).scalar() or 0
    total_players = db.query(func.count(PlayerStat.id)).scalar() or 0

    mode_rows = (
        db.query(MatchRecord.mode, func.count(MatchRecord.id)).group_by(MatchRecord.mode).all()
    )
    size_rows = (
        db.query(MatchRecord.board_size, func.count(MatchRecord.id))
        .group_by(MatchRecord.board_size)
        .order_by(MatchRecord.board_size)
        .all()
    )

    return GlobalStatsResponse(
        total_matches=int(total_matches),
        total_boxes_captured=int(total_boxes),
        total_players=int(total_players),
        by_mode={mode: int(count) for mode, count in mode_rows},
        by_board_size={f"{size}x{size}": int(count) for size, count in size_rows},
    )
