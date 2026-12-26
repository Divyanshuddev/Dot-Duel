"""Authoritative real-time multiplayer room manager with WebSockets."""

from __future__ import annotations

import asyncio
import logging
import secrets
import time
from dataclasses import dataclass, field
from typing import Literal

from fastapi import WebSocket

from app.config import get_settings
from app.database import SessionLocal
from app.game_engine import GameEngine, InvalidMoveError, Orientation, PlayerId
from app.persistence import persist_completed_match

logger = logging.getLogger(__name__)

# Unambiguous room-code alphabet (omits 0, O, 1, I, L)
ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
ROOM_CODE_LENGTH = 6


def _generate_room_code(existing: set[str]) -> str:
    for _ in range(100):
        code = "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(ROOM_CODE_LENGTH))
        if code not in existing:
            return code
    raise RuntimeError("Failed to generate a unique room code.")


class RoomError(Exception):
    """Domain error for room lookup/join/state operations."""

    def __init__(self, message: str, status_code: int = 400, code: str = "room_error") -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code


@dataclass(slots=True)
class RoomPlayer:
    seat: PlayerId
    token: str
    name: str
    color: str
    connected: bool = False
    disconnected_at: float | None = None
    rematch_ready: bool = False
    websocket: WebSocket | None = None

    def public_dict(self) -> dict[str, object]:
        return {
            "seat": self.seat,
            "name": self.name,
            "color": self.color,
            "connected": self.connected,
            "rematch_ready": self.rematch_ready,
        }


@dataclass(slots=True)
class Room:
    code: str
    engine: GameEngine
    turn_timer_seconds: int = 0
    players: dict[int, RoomPlayer] = field(default_factory=dict)
    status: Literal["waiting", "playing", "finished"] = "waiting"
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)
    turn_deadline: float | None = None
    round_number: int = 1
    persisted_round: int = 0
    starting_seat: PlayerId = 1
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    timer_task: asyncio.Task[None] | None = None

    def players_public(self) -> list[dict[str, object]]:
        return [self.players[seat].public_dict() for seat in sorted(self.players)]

    def player_by_token(self, token: str | None) -> RoomPlayer | None:
        if not token:
            return None
        for p in self.players.values():
            if secrets.compare_digest(p.token, token):
                return p
        return None

    def build_state_payload(self, viewer_seat: int | None = None) -> dict[str, object]:
        state = self.engine.to_compact_state()
        state["roomCode"] = self.code
        state["roomStatus"] = self.status
        state["turnTimerSeconds"] = self.turn_timer_seconds
        state["turnDeadline"] = round(self.turn_deadline, 3) if self.turn_deadline else None
        state["roundNumber"] = self.round_number
        state["players"] = self.players_public()
        state["viewerSeat"] = viewer_seat
        state["serverTime"] = round(time.time(), 3)
        return state


class RoomManager:
    """In-memory authoritative coordinator for private WebSocket rooms."""

    def __init__(self) -> None:
        self._rooms: dict[str, Room] = {}
        self._manager_lock = asyncio.Lock()

    async def _cleanup_expired_locked(self) -> None:
        settings = get_settings()
        ttl_seconds = settings.room_ttl_minutes * 60
        grace_seconds = settings.room_reconnect_grace_seconds
        now = time.time()
        expired: list[str] = []

        for code, room in self._rooms.items():
            all_disconnected = all(not p.connected for p in room.players.values())
            if now - room.updated_at > ttl_seconds and all_disconnected:
                expired.append(code)
            elif (
                room.status == "waiting"
                and len(room.players) == 1
                and all_disconnected
                and (now - room.updated_at > grace_seconds * 4)
            ):
                expired.append(code)

        for code in expired:
            room = self._rooms.pop(code)
            self._cancel_timer(room)

    def _cancel_timer(self, room: Room) -> None:
        if room.timer_task and not room.timer_task.done():
            room.timer_task.cancel()
        room.timer_task = None
        room.turn_deadline = None

    def _schedule_timer(self, room: Room) -> None:
        self._cancel_timer(room)
        if room.turn_timer_seconds <= 0 or room.status != "playing":
            return
        deadline = time.time() + room.turn_timer_seconds
        room.turn_deadline = deadline
        room.timer_task = asyncio.create_task(self._watch_turn_timer(room.code, deadline))

    async def _watch_turn_timer(self, code: str, expected_deadline: float) -> None:
        try:
            delay = max(0.05, expected_deadline - time.time())
            await asyncio.sleep(delay)
        except asyncio.CancelledError:
            return

        room = self._rooms.get(code)
        if room is None:
            return

        async with room.lock:
            if room.status != "playing" or room.turn_deadline != expected_deadline:
                return
            timeout_move = room.engine.pick_timeout_move()
            if timeout_move is None:
                return
            ori, row, col = timeout_move
            move = room.engine.apply_move(ori, row, col, auto_move=True)
            room.updated_at = time.time()
            await self._after_move_locked(room, move.to_dict(), timed_out=True)

    async def _send_safe(self, player: RoomPlayer, payload: dict[str, object]) -> None:
        ws = player.websocket
        if ws is None:
            return
        try:
            await ws.send_json(payload)
        except Exception:
            player.connected = False
            player.websocket = None
            player.disconnected_at = time.time()

    async def _broadcast_locked(self, room: Room, payload: dict[str, object]) -> None:
        targets = [p for p in room.players.values() if p.websocket is not None]
        if not targets:
            return
        await asyncio.gather(*(self._send_safe(p, payload) for p in targets), return_exceptions=True)

    def _persist_room_match_sync(self, room: Room) -> str | None:
        p1 = room.players.get(1)
        p2 = room.players.get(2)
        if p1 is None or p2 is None:
            return None
        db = SessionLocal()
        try:
            record = persist_completed_match(
                db,
                mode="online",
                board_size=room.engine.size,
                player1_name=p1.name,
                player2_name=p2.name,
                player1_color=p1.color,
                player2_color=p2.color,
                player1_score=room.engine.scores[1],
                player2_score=room.engine.scores[2],
                duration_seconds=room.engine.duration_seconds,
                moves=room.engine.export_moves(),
                room_code=room.code,
            )
            return record.id
        except Exception:
            logger.exception("Failed to persist finished online match for room %s", room.code)
            db.rollback()
            return None
        finally:
            db.close()

    async def _after_move_locked(
        self,
        room: Room,
        move_dict: dict[str, object],
        *,
        timed_out: bool = False,
    ) -> None:
        match_id: str | None = None
        if room.engine.status == "finished":
            room.status = "finished"
            self._cancel_timer(room)
            if room.persisted_round < room.round_number:
                room.persisted_round = room.round_number
                match_id = await asyncio.to_thread(self._persist_room_match_sync, room)
        else:
            self._schedule_timer(room)

        delta: dict[str, object] = {
            "type": "move_applied",
            "move": move_dict,
            "scores": [room.engine.scores[1], room.engine.scores[2]],
            "currentPlayer": room.engine.current_player,
            "movesCount": room.engine.moves_count,
            "status": room.engine.status,
            "roomStatus": room.status,
            "winner": room.engine.winner,
            "timedOut": timed_out,
            "turnDeadline": round(room.turn_deadline, 3) if room.turn_deadline else None,
            "serverTime": round(time.time(), 3),
        }
        if match_id:
            delta["matchId"] = match_id
        await self._broadcast_locked(room, delta)

    async def create_room(
        self,
        *,
        board_size: int,
        player_name: str,
        player_color: str,
        turn_timer_seconds: int = 0,
    ) -> tuple[Room, RoomPlayer]:
        async with self._manager_lock:
            await self._cleanup_expired_locked()
            code = _generate_room_code(set(self._rooms.keys()))
            engine = GameEngine(size=board_size)
            token = secrets.token_urlsafe(24)
            host = RoomPlayer(seat=1, token=token, name=player_name, color=player_color)
            room = Room(
                code=code,
                engine=engine,
                turn_timer_seconds=turn_timer_seconds,
                players={1: host},
                status="waiting",
            )
            self._rooms[code] = room
            return room, host

    async def get_room(self, code: str) -> Room:
        normalized = code.strip().upper()
        room = self._rooms.get(normalized)
        if room is None:
            raise RoomError(f"Room '{normalized}' was not found or has expired.", status_code=404, code="room_not_found")
        return room

    async def join_room(
        self,
        code: str,
        *,
        player_name: str,
        player_color: str,
    ) -> tuple[Room, RoomPlayer]:
        room = await self.get_room(code)
        async with room.lock:
            if 2 in room.players:
                raise RoomError("This room is already full.", status_code=409, code="room_full")
            # Avoid identical color collisions by shifting gently if host picked exact same hex
            final_color = player_color
            if room.players[1].color.upper() == player_color.upper():
                final_color = "#FF7D9D" if player_color.upper() != "#FF7D9D" else "#5EE0E9"

            token = secrets.token_urlsafe(24)
            guest = RoomPlayer(seat=2, token=token, name=player_name, color=final_color)
            room.players[2] = guest
            room.status = "playing"
            room.engine.started_at = time.time()
            room.updated_at = time.time()
            self._schedule_timer(room)
            await self._broadcast_locked(
                room,
                {
                    "type": "player_joined",
                    "players": room.players_public(),
                    "roomStatus": room.status,
                    "turnDeadline": round(room.turn_deadline, 3) if room.turn_deadline else None,
                    "serverTime": round(time.time(), 3),
                },
            )
            return room, guest

    async def connect_socket(
        self,
        code: str,
        token: str,
        websocket: WebSocket,
    ) -> tuple[Room, RoomPlayer]:
        room = await self.get_room(code)
        async with room.lock:
            player = room.player_by_token(token)
            if player is None:
                raise RoomError("Invalid or unauthorized player token.", status_code=403, code="unauthorized")

            # Replace any stale socket for the same seat cleanly
            old_ws = player.websocket
            if old_ws is not None and old_ws is not websocket:
                try:
                    await old_ws.close(code=4000, reason="Replaced by newer connection")
                except Exception:
                    pass

            player.websocket = websocket
            player.connected = True
            player.disconnected_at = None
            room.updated_at = time.time()

            # Send authoritative snapshot directly to connecting player
            await self._send_safe(
                player,
                {
                    "type": "room_state",
                    "state": room.build_state_payload(viewer_seat=player.seat),
                },
            )

            # Notify opponent of presence change
            await self._broadcast_locked(
                room,
                {
                    "type": "presence",
                    "seat": player.seat,
                    "connected": True,
                    "players": room.players_public(),
                },
            )
            return room, player

    async def disconnect_socket(self, room: Room, player: RoomPlayer, websocket: WebSocket) -> None:
        async with room.lock:
            # Ignore stale socket teardown if player already reconnected on a new socket
            if player.websocket is not websocket:
                return
            player.websocket = None
            player.connected = False
            player.disconnected_at = time.time()
            room.updated_at = time.time()
            await self._broadcast_locked(
                room,
                {
                    "type": "presence",
                    "seat": player.seat,
                    "connected": False,
                    "players": room.players_public(),
                },
            )

    async def handle_ws_message(self, room: Room, player: RoomPlayer, message: dict[str, object]) -> None:
        msg_type = message.get("type")

        if msg_type == "ping":
            await self._send_safe(player, {"type": "pong", "serverTime": round(time.time(), 3)})
            return

        async with room.lock:
            if msg_type == "move":
                if room.status != "playing":
                    await self._send_safe(
                        player,
                        {
                            "type": "error",
                            "code": "game_not_active",
                            "message": "Cannot make a move until both players are in an active match.",
                        },
                    )
                    return

                orientation = message.get("orientation")
                row = message.get("row")
                col = message.get("col")
                if not isinstance(orientation, str) or not isinstance(row, int) or not isinstance(col, int):
                    await self._send_safe(
                        player,
                        {
                            "type": "error",
                            "code": "invalid_payload",
                            "message": "Move requires orientation ('h'|'v'), integer row, and integer col.",
                        },
                    )
                    return

                try:
                    move = room.engine.apply_move(
                        orientation=orientation,  # type: ignore[arg-type]
                        row=row,
                        col=col,
                        player=player.seat,
                    )
                except InvalidMoveError as exc:
                    await self._send_safe(
                        player,
                        {"type": "error", "code": exc.code, "message": str(exc)},
                    )
                    return

                room.updated_at = time.time()
                await self._after_move_locked(room, move.to_dict(), timed_out=False)
                return

            if msg_type == "request_rematch":
                if room.status != "finished":
                    await self._send_safe(
                        player,
                        {
                            "type": "error",
                            "code": "rematch_unavailable",
                            "message": "Rematch is only available after the current game ends.",
                        },
                    )
                    return
                if len(room.players) < 2:
                    return

                player.rematch_ready = True
                room.updated_at = time.time()

                if all(p.rematch_ready for p in room.players.values()):
                    # Alternate starting seat for competitive fairness
                    room.starting_seat = 2 if room.starting_seat == 1 else 1
                    room.round_number += 1
                    room.engine.reset()
                    room.engine.current_player = room.starting_seat
                    room.status = "playing"
                    for p in room.players.values():
                        p.rematch_ready = False
                    self._schedule_timer(room)

                    # Send tailored room_state to each connected seat so viewerSeat stays accurate
                    for p in room.players.values():
                        await self._send_safe(
                            p,
                            {
                                "type": "room_state",
                                "reason": "rematch_started",
                                "state": room.build_state_payload(viewer_seat=p.seat),
                            },
                        )
                else:
                    await self._broadcast_locked(
                        room,
                        {
                            "type": "rematch_state",
                            "players": room.players_public(),
                        },
                    )
                return

            if msg_type == "request_sync":
                await self._send_safe(
                    player,
                    {
                        "type": "room_state",
                        "state": room.build_state_payload(viewer_seat=player.seat),
                    },
                )
                return

            await self._send_safe(
                player,
                {
                    "type": "error",
                    "code": "unknown_message_type",
                    "message": f"Unsupported message type: {msg_type}",
                },
            )


room_manager = RoomManager()
