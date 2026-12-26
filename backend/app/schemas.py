"""Pydantic v2 request and response schemas for REST and WebSocket APIs."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.game_engine import MAX_BOARD_SIZE, MIN_BOARD_SIZE

HEX_COLOR_PATTERN = r"^#[0-9A-Fa-f]{6}$"


class CreateRoomRequest(BaseModel):
    board_size: int = Field(default=5, ge=MIN_BOARD_SIZE, le=MAX_BOARD_SIZE)
    player_name: str = Field(default="Player 1", min_length=1, max_length=32)
    player_color: str = Field(default="#5EE0E9", pattern=HEX_COLOR_PATTERN)
    turn_timer_seconds: Literal[0, 15, 30, 60] = 0

    @field_validator("player_name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        return cleaned or "Player 1"


class JoinRoomRequest(BaseModel):
    player_name: str = Field(default="Player 2", min_length=1, max_length=32)
    player_color: str = Field(default="#FF7D9D", pattern=HEX_COLOR_PATTERN)

    @field_validator("player_name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        return cleaned or "Player 2"


class RoomPlayerPublic(BaseModel):
    seat: Literal[1, 2]
    name: str
    color: str
    connected: bool
    rematch_ready: bool = False


class RoomCreatedResponse(BaseModel):
    room_code: str
    player_token: str
    seat: Literal[1, 2]
    board_size: int
    turn_timer_seconds: int
    status: Literal["waiting", "playing", "finished"]
    players: list[RoomPlayerPublic]


class RoomInfoResponse(BaseModel):
    room_code: str
    board_size: int
    turn_timer_seconds: int
    status: Literal["waiting", "playing", "finished"]
    seats_filled: int
    players: list[RoomPlayerPublic]
    can_join: bool


class MatchMovePayload(BaseModel):
    index: int | None = None
    orientation: Literal["h", "v"]
    row: int = Field(ge=0, lt=MAX_BOARD_SIZE)
    col: int = Field(ge=0, lt=MAX_BOARD_SIZE)
    player: Literal[1, 2]
    completedBoxes: list[list[int]] = Field(default_factory=list)
    nextPlayer: Literal[1, 2] | None = None
    timestamp: float | None = None
    autoMove: bool = False


class CreateMatchRequest(BaseModel):
    room_code: str | None = Field(default=None, max_length=12)
    mode: Literal["local", "ai", "online"]
    ai_difficulty: Literal["easy", "medium", "hard", "expert"] | None = None
    board_size: int = Field(ge=MIN_BOARD_SIZE, le=MAX_BOARD_SIZE)
    player1_name: str = Field(min_length=1, max_length=40)
    player2_name: str = Field(min_length=1, max_length=40)
    player1_color: str = Field(pattern=HEX_COLOR_PATTERN)
    player2_color: str = Field(pattern=HEX_COLOR_PATTERN)
    player1_score: int = Field(ge=0)
    player2_score: int = Field(ge=0)
    duration_seconds: int = Field(ge=0, default=0)
    moves: list[MatchMovePayload] = Field(default_factory=list)

    @field_validator("player1_name", "player2_name")
    @classmethod
    def clean_player_names(cls, v: str) -> str:
        return " ".join(v.strip().split()) or "Player"


class MatchSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    room_code: str | None
    mode: str
    ai_difficulty: str | None
    board_size: int
    total_boxes: int
    total_lines: int
    player1_name: str
    player2_name: str
    player1_color: str
    player2_color: str
    player1_score: int
    player2_score: int
    winner: int
    winner_name: str | None
    total_moves: int
    duration_seconds: int
    created_at: datetime


class MatchDetailResponse(MatchSummaryResponse):
    moves: list[dict[str, object]]


class LeaderboardEntryResponse(BaseModel):
    rank: int
    display_name: str
    games_played: int
    wins: int
    losses: int
    draws: int
    win_rate: float
    boxes_captured: int
    online_wins: int
    online_games: int
    ai_wins: int
    ai_games: int
    best_streak: int
    last_played_at: datetime


class GlobalStatsResponse(BaseModel):
    total_matches: int
    total_boxes_captured: int
    total_players: int
    by_mode: dict[str, int]
    by_board_size: dict[str, int]
