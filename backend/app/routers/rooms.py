"""REST + WebSocket routes for private multiplayer rooms."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect

from app.config import get_settings
from app.room_manager import RoomError, room_manager
from app.schemas import (
    CreateRoomRequest,
    JoinRoomRequest,
    RoomCreatedResponse,
    RoomInfoResponse,
    RoomPlayerPublic,
)

router = APIRouter(tags=["rooms"])


@router.post("/api/rooms", response_model=RoomCreatedResponse, status_code=201)
async def create_room(payload: CreateRoomRequest) -> RoomCreatedResponse:
    room, host = await room_manager.create_room(
        board_size=payload.board_size,
        player_name=payload.player_name,
        player_color=payload.player_color,
        turn_timer_seconds=payload.turn_timer_seconds,
    )
    return RoomCreatedResponse(
        room_code=room.code,
        player_token=host.token,
        seat=host.seat,
        board_size=room.engine.size,
        turn_timer_seconds=room.turn_timer_seconds,
        status=room.status,
        players=[RoomPlayerPublic(**p) for p in room.players_public()],
    )


@router.get("/api/rooms/{room_code}", response_model=RoomInfoResponse)
async def get_room_info(room_code: str) -> RoomInfoResponse:
    try:
        room = await room_manager.get_room(room_code)
    except RoomError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": str(exc)}) from exc

    return RoomInfoResponse(
        room_code=room.code,
        board_size=room.engine.size,
        turn_timer_seconds=room.turn_timer_seconds,
        status=room.status,
        seats_filled=len(room.players),
        players=[RoomPlayerPublic(**p) for p in room.players_public()],
        can_join=len(room.players) < 2,
    )


@router.post("/api/rooms/{room_code}/join", response_model=RoomCreatedResponse)
async def join_room(room_code: str, payload: JoinRoomRequest) -> RoomCreatedResponse:
    try:
        room, guest = await room_manager.join_room(
            room_code,
            player_name=payload.player_name,
            player_color=payload.player_color,
        )
    except RoomError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": str(exc)}) from exc

    return RoomCreatedResponse(
        room_code=room.code,
        player_token=guest.token,
        seat=guest.seat,
        board_size=room.engine.size,
        turn_timer_seconds=room.turn_timer_seconds,
        status=room.status,
        players=[RoomPlayerPublic(**p) for p in room.players_public()],
    )


@router.websocket("/ws/rooms/{room_code}")
async def room_websocket(
    websocket: WebSocket,
    room_code: str,
    token: str = Query(default=""),
) -> None:
    origin = websocket.headers.get("origin")
    if not get_settings().is_origin_allowed(origin):
        await websocket.close(code=4403, reason="origin_not_allowed")
        return

    await websocket.accept()
    try:
        room, player = await room_manager.connect_socket(room_code, token, websocket)
    except RoomError as exc:
        await websocket.send_json({"type": "error", "code": exc.code, "message": str(exc)})
        await websocket.close(code=4403 if exc.status_code == 403 else 4404, reason=exc.code)
        return

    try:
        while True:
            data = await websocket.receive_json()
            if not isinstance(data, dict):
                await websocket.send_json(
                    {"type": "error", "code": "invalid_payload", "message": "Messages must be JSON objects."}
                )
                continue
            await room_manager.handle_ws_message(room, player, data)
    except WebSocketDisconnect:
        pass
    finally:
        await room_manager.disconnect_socket(room, player, websocket)
