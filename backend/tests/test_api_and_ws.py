"""Integration tests for REST endpoints, WebSocket sync, reconnection, and anti-cheat."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Use an isolated temporary SQLite database for backend tests
_TMP_DB = Path(tempfile.gettempdir()) / "dot_duel_test_suite.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB}"
os.environ["APP_ENV"] = "test"

from app.config import get_settings  # noqa: E402

get_settings.cache_clear()

from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def reset_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


def test_neon_url_normalization_and_pooling(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.config import is_pooled_postgres_url, normalize_database_url

    pooled = "postgres://u:p@ep-cool-pooler.us-east-2.aws.neon.tech/neondb"
    direct = "postgresql://u:p@ep-cool.us-east-2.aws.neon.tech/neondb"

    norm_pooled = normalize_database_url(pooled)
    norm_direct = normalize_database_url(direct)

    assert norm_pooled == "postgresql+psycopg://u:p@ep-cool-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require"
    assert norm_direct == "postgresql+psycopg://u:p@ep-cool.us-east-2.aws.neon.tech/neondb?sslmode=require"
    assert is_pooled_postgres_url(norm_pooled) is True
    assert is_pooled_postgres_url(norm_direct) is False

    # Existing sslmode should be preserved untouched
    already_ssl = "postgresql://u:p@ep-cool-pooler.us-east-2.aws.neon.tech/neondb?sslmode=verify-full"
    assert "sslmode=verify-full" in normalize_database_url(already_ssl)

    monkeypatch.setenv("DATABASE_URL", pooled)
    monkeypatch.setenv("DATABASE_URL_UNPOOLED", direct)
    get_settings.cache_clear()
    try:
        settings = get_settings()
        assert settings.sqlalchemy_database_url == norm_pooled
        assert settings.sqlalchemy_migration_url == norm_direct
    finally:
        get_settings.cache_clear()


def test_health_endpoint() -> None:
    with TestClient(app) as client:
        root_res = client.get("/")
        assert root_res.status_code == 200
        assert root_res.json()["service"] == "dot-duel-api"

        res = client.get("/api/health")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert body["database"] == "connected"


def test_cors_and_ws_origin_matching(monkeypatch: pytest.MonkeyPatch) -> None:
    from starlette.websockets import WebSocketDisconnect

    monkeypatch.setenv("CORS_ORIGINS", "https://dot-duel.vercel.app/, http://localhost:3000")
    monkeypatch.setenv("CORS_ORIGIN_REGEX", r"^https://dot-duel(-[a-z0-9-]+)?\.vercel\.app$")
    get_settings.cache_clear()
    try:
        settings = get_settings()
        assert settings.cors_origin_list == ["https://dot-duel.vercel.app", "http://localhost:3000"]
        assert settings.is_origin_allowed("https://dot-duel.vercel.app") is True
        assert settings.is_origin_allowed("https://dot-duel.vercel.app/") is True
        assert settings.is_origin_allowed("https://dot-duel-git-feat.vercel.app") is True
        assert settings.is_origin_allowed("https://evil.example.com") is False
        assert settings.is_origin_allowed(None) is True

        with TestClient(app) as client:
            with pytest.raises(WebSocketDisconnect):
                with client.websocket_connect(
                    "/ws/rooms/ABCDEF?token=bad",
                    headers={"Origin": "https://evil.example.com"},
                ) as ws:
                    ws.receive_json()
    finally:
        get_settings.cache_clear()


def test_room_lifecycle_websocket_sync_cheat_prevention_and_reconnect() -> None:
    with TestClient(app) as client:
        create_res = client.post(
            "/api/rooms",
            json={
                "board_size": 3,
                "player_name": "Nova",
                "player_color": "#5EE0E9",
                "turn_timer_seconds": 0,
            },
        )
        assert create_res.status_code == 201
        created = create_res.json()
        code = created["room_code"]
        p1_token = created["player_token"]
        assert created["seat"] == 1
        assert len(code) == 6

        # Room info reflects 1 seated player
        info = client.get(f"/api/rooms/{code}").json()
        assert info["seats_filled"] == 1
        assert info["can_join"] is True

        # Player 2 joins
        join_res = client.post(
            f"/api/rooms/{code}/join",
            json={"player_name": "Vex", "player_color": "#FF7D9D"},
        )
        assert join_res.status_code == 200
        joined = join_res.json()
        p2_token = joined["player_token"]
        assert joined["seat"] == 2
        assert joined["status"] == "playing"

        # Third player cannot join full room
        full_res = client.post(
            f"/api/rooms/{code}/join",
            json={"player_name": "Intruder", "player_color": "#FBBF24"},
        )
        assert full_res.status_code == 409

        # Unauthorized token is rejected before valid sockets connect
        with client.websocket_connect(f"/ws/rooms/{code}?token=bad-token") as ws_bad:
            err = ws_bad.receive_json()
            assert err["type"] == "error"
            assert err["code"] == "unauthorized"

        # Connect both sockets
        with client.websocket_connect(f"/ws/rooms/{code}?token={p1_token}") as ws1:
            init1 = ws1.receive_json()
            assert init1["type"] == "room_state"
            assert init1["state"]["viewerSeat"] == 1
            pres1 = ws1.receive_json()
            assert pres1["type"] == "presence"

            with client.websocket_connect(f"/ws/rooms/{code}?token={p2_token}") as ws2:
                init2 = ws2.receive_json()
                assert init2["type"] == "room_state"
                assert init2["state"]["viewerSeat"] == 2
                assert ws2.receive_json()["type"] == "presence"
                assert ws1.receive_json()["type"] == "presence"

                # Player 2 trying to move on Player 1's turn is rejected
                ws2.send_json({"type": "move", "orientation": "h", "row": 0, "col": 0})
                wrong = ws2.receive_json()
                assert wrong["type"] == "error"
                assert wrong["code"] == "wrong_turn"

                # Valid move by Player 1 syncs to both players
                ws1.send_json({"type": "move", "orientation": "h", "row": 0, "col": 0})
                m1_p1 = ws1.receive_json()
                m1_p2 = ws2.receive_json()
                assert m1_p1["type"] == "move_applied"
                assert m1_p2["type"] == "move_applied"
                assert m1_p1["currentPlayer"] == 2

                # Duplicate move rejected
                ws2.send_json({"type": "move", "orientation": "h", "row": 0, "col": 0})
                dup = ws2.receive_json()
                assert dup["type"] == "error"
                assert dup["code"] == "line_already_drawn"

            # ws2 disconnected -> reconnect with same token and verify state preserved
            assert ws1.receive_json()["type"] == "presence"
            with client.websocket_connect(f"/ws/rooms/{code}?token={p2_token}") as ws2_re:
                re_state = ws2_re.receive_json()
                assert re_state["type"] == "room_state"
                assert re_state["state"]["movesCount"] == 1
                assert re_state["state"]["currentPlayer"] == 2
                assert ws2_re.receive_json()["type"] == "presence"
                assert ws1.receive_json()["type"] == "presence"

                # Complete remaining 11 moves to finish the 3x3 online match
                remaining = [
                    ("v", 0, 0), ("v", 0, 1), ("h", 1, 0),  # box (0,0) completed
                    ("h", 0, 1), ("h", 1, 1), ("v", 0, 2),
                    ("h", 2, 0), ("h", 2, 1), ("v", 1, 0), ("v", 1, 1), ("v", 1, 2),
                ]
                current = 2
                for ori, r, c in remaining:
                    sock = ws1 if current == 1 else ws2_re
                    sock.send_json({"type": "move", "orientation": ori, "row": r, "col": c})
                    ev1 = ws1.receive_json()
                    ev2 = ws2_re.receive_json()
                    assert ev1["type"] == "move_applied"
                    assert ev2["type"] == "move_applied"
                    current = ev1["currentPlayer"]

                assert ev1["status"] == "finished"
                assert ev1["matchId"] is not None

                # Verify persisted match and leaderboard updated
                matches = client.get("/api/matches").json()
                assert len(matches) == 1
                assert matches[0]["mode"] == "online"
                assert matches[0]["total_moves"] == 12

                board = client.get("/api/leaderboard").json()
                assert len(board) == 2

                # Rematch handshake: both players must request rematch
                ws1.send_json({"type": "request_rematch"})
                r1_a = ws1.receive_json()
                r1_b = ws2_re.receive_json()
                assert r1_a["type"] == "rematch_state"
                assert r1_b["type"] == "rematch_state"

                ws2_re.send_json({"type": "request_rematch"})
                reset1 = ws1.receive_json()
                reset2 = ws2_re.receive_json()
                assert reset1["type"] == "room_state"
                assert reset1["reason"] == "rematch_started"
                assert reset1["state"]["movesCount"] == 0
                assert reset2["state"]["roundNumber"] == 2
                # Starting seat alternates to seat 2
                assert reset1["state"]["currentPlayer"] == 2


def test_matches_leaderboard_and_replay_endpoints() -> None:
    with TestClient(app) as client:
        res = client.post(
            "/api/matches",
            json={
                "mode": "local",
                "board_size": 3,
                "player1_name": "Kai",
                "player2_name": "Mira",
                "player1_color": "#5EE0E9",
                "player2_color": "#FF7D9D",
                "player1_score": 3,
                "player2_score": 1,
                "duration_seconds": 42,
                "moves": [
                    {"index": 0, "orientation": "h", "row": 0, "col": 0, "player": 1, "completedBoxes": [], "nextPlayer": 2},
                ],
            },
        )
        assert res.status_code == 201
        match_id = res.json()["id"]

        detail = client.get(f"/api/matches/{match_id}")
        assert detail.status_code == 200
        assert detail.json()["winner"] == 1
        assert len(detail.json()["moves"]) == 1

        # Reject impossible score totals
        bad = client.post(
            "/api/matches",
            json={
                "mode": "local",
                "board_size": 3,
                "player1_name": "Kai",
                "player2_name": "Mira",
                "player1_color": "#5EE0E9",
                "player2_color": "#FF7D9D",
                "player1_score": 4,
                "player2_score": 1,
                "duration_seconds": 10,
                "moves": [],
            },
        )
        assert bad.status_code == 422

        stats = client.get("/api/stats").json()
        assert stats["total_matches"] == 1
        assert stats["total_players"] == 2
