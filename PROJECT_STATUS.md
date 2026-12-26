# PROJECT_STATUS.md — Dot Duel

Last updated: 2026-12-26

## Implementation Status

| Phase | Scope | Status |
|---|---|---|
| Phase 1 | Core O(1) game engine (TS + Python) & local pass-and-play | Complete |
| Phase 2 | High-DPI Canvas board (`3×3`–`30×30`), pan/zoom/pinch, keyboard nav, fullscreen, mobile touch targets | Complete |
| Phase 3 | Computer AI (`Easy`, `Medium`, `Hard`, `Expert` with double-cross endgame) | Complete |
| Phase 4 | Online multiplayer WebSocket rooms, tokens, reconnection, turn timers, rematch | Complete |
| Phase 5 | Match history, personal stats, leaderboard, 4 themes, player colors, autosave, replay viewer | Complete |
| Phase 6 | Automated tests, production build, documentation, Vercel & Render deployment configs (no Docker) | Complete |

## Verification Results

### Backend (`backend/`)
- `uv sync`: Installed Python 3.12 dependencies (`fastapi`, `uvicorn`, `pydantic`, `sqlalchemy`, `psycopg[binary]`, `websockets`, `pytest`, `httpx`).
- `uv run pytest -v`: **22 passed, 0 failed** (1.59s)
  - Board dimension formulas (`3×3`, `5×5`, `10×10`, `15×15`, `20×20`, `30×30`) & invalid size rejection
  - Horizontal/vertical moves, diagonal/invalid orientation rejection, bounds, duplicate moves, wrong-turn checks
  - Single-square capture, double-square capture (+2 points), extra turns, draw (2–2 on `3×3`), winner detection, undo, replay
  - REST room creation/lookup/join/409 full-room check
  - Unauthorized WS token rejection, wrong-turn & duplicate WS move rejection
  - Disconnect & reconnect with state preservation
  - Full 12-move online game completion, DB persistence, leaderboard aggregation, rematch handshake with alternating starter
  - Match creation, replay detail fetch, invalid score rejection (422), global stats
- **Live Uvicorn concurrency check** (`127.0.0.1:8012`):
  - `GET /api/health` returned `{"status": "ok", "service": "dot-duel-api", "database": "connected"}`
  - Simultaneous moves from 2 live WebSocket clients serialized safely under per-room `asyncio.Lock` (1 move committed, concurrent rival rejected with `line_already_drawn`)
  - Heartbeat `ping` / `pong` with `serverTime` verified
  - `postgres://` and `postgresql://` → `postgresql+psycopg://` URL normalization verified

### Frontend (`frontend/`)
- `npm run typecheck`: **0 errors**
- `npm run lint`: **0 errors, 0 warnings**
- `npm test` (Node 22 `--experimental-strip-types`): **7 passed, 0 failed** (22ms)
  - All board size formulas (`3×3` through `30×30`), dot-to-edge diagonal rejection, duplicate rejection, double captures, extra turns, undo, replay, exact draw, compact WS snapshot decoding, all 4 AI difficulties completing full games legally, and Expert AI 30×30 latency (`2.6ms`).
- `npm run build` (self-hosted `@fontsource-variable/space-grotesk` & `@fontsource-variable/jetbrains-mono`): **Compiled cleanly**
  - `/` 162 KB, `/play` 177 KB, `/history` 170 KB, `/leaderboard` 119 KB, `/room/[code]` 180 KB, `/manifest.webmanifest` 103 KB
- **Production server route check** (`next start` on `127.0.0.1:3012`):
  - `/`, `/play`, `/history`, `/leaderboard`, `/room/DEMO99`, `/manifest.webmanifest` all returned **HTTP 200**.

## Known Gaps / Next Verification Steps
- **Interactive Chrome visual verification**: Could not connect to Chrome DevTools (`/home/divyanshu/.config/google-chrome/DevToolsActivePort` not present). Once Chrome remote debugging is enabled (or when previewing locally at `http://localhost:3000`), verify Canvas hover/click ergonomics, visual theme polish (`neon-dark`, `light`, `arcade`, `notebook`), confetti overlay, mobile pinch-to-zoom (`390×844`), and two-tab online room play.
- **PostgreSQL production verification**: Local tests used SQLite (`DATABASE_URL=sqlite:///...`) because local PostgreSQL service was not running on port 5432. Test against Render Postgres or Neon Postgres before launch by setting `DATABASE_URL` in `backend/.env`.
- **Single-instance room state**: Active online rooms are stored in memory inside `RoomManager` for low-latency WebSocket broadcasting. If horizontally scaling backend instances later, add a Redis pub/sub room adapter.
