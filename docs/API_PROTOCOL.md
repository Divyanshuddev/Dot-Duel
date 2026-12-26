# Dot Duel — REST & WebSocket Protocol

## REST Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Service and PostgreSQL health check |
| `POST` | `/api/rooms` | Create a private room (returns `room_code` + host `player_token`) |
| `GET` | `/api/rooms/{code}` | Fetch public room status (`can_join`, players, size, timer) |
| `POST` | `/api/rooms/{code}/join` | Join open room as Seat 2 (returns `player_token`) |
| `POST` | `/api/matches` | Persist completed local/AI match & update leaderboard stats |
| `GET` | `/api/matches` | List matches (filters: `mode`, `board_size`, `limit`, `offset`) |
| `GET` | `/api/matches/{id}` | Fetch match summary plus full `moves` array for replay |
| `GET` | `/api/leaderboard` | Ranked player standings (filter: `mode=online|ai`) |
| `GET` | `/api/stats` | Global counts across modes and board sizes |

## WebSocket Endpoint

```
ws(s)://<API_HOST>/ws/rooms/{room_code}?token={player_token}
```

### Client → Server Messages

- **Apply move**
  ```json
  { "type": "move", "orientation": "h", "row": 0, "col": 1 }
  ```
- **Request rematch** (only after `roomStatus === "finished"`; resets with alternating starter once both seats ready)
  ```json
  { "type": "request_rematch" }
  ```
- **Request full state resync**
  ```json
  { "type": "request_sync" }
  ```
- **Keepalive ping**
  ```json
  { "type": "ping" }
  ```

### Server → Client Messages

- `room_state`: Compact full snapshot sent on connect, reconnect, explicit resync, and rematch start. Board edges (`hLines`, `vLines`, `boxes`) are encoded as digit strings (`"0"`, `"1"`, `"2"`).
- `player_joined`: Broadcast when Seat 2 joins; transitions room to `"playing"`.
- `presence`: Broadcast when either seat connects or disconnects.
- `move_applied`: Compact delta broadcast after every validated move (or automatic turn-timer move). Includes `move`, `scores`, `currentPlayer`, `movesCount`, `status`, `roomStatus`, `winner`, `timedOut`, `turnDeadline`, `serverTime`, and `matchId` when finished.
- `rematch_state`: Broadcast when one player has requested a rematch.
- `pong`: Heartbeat response containing `serverTime` for drift-free timer display.
- `error`: Machine-readable `code` + human `message` (`unauthorized`, `wrong_turn`, `line_already_drawn`, `invalid_orientation`, `out_of_bounds`, `game_not_active`, etc.).
