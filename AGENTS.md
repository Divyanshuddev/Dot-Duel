# AGENTS.md — Dot Duel Engineering Continuity Guide

This file guides AI coding agents (**Antigravity IDE**, **Codex**, or similar tools) working in this repository.

## Project Summary
**Dot Duel** is a responsive multiplayer **Dots & Boxes** strategy game supporting grid sizes from **3×3 to 30×30** (dots), local pass-and-play (offline-capable), 4-level computer AI, real-time WebSocket online rooms with reconnection and optional turn timers, PostgreSQL-backed match history and leaderboards, move-by-move replay, and 4 themes (`neon-dark`, `light`, `arcade`, `notebook`).

**Deployment targets:**
- Frontend: **Vercel** (`frontend/`, Next.js App Router)
- Backend: **Render** (`backend/`, FastAPI + Astral `uv`, native Python — **NO Docker**)
- Database: **PostgreSQL** (`DATABASE_URL`, normalized automatically to `postgresql+psycopg://`)

## Repository Layout
```
Dot Duel/ (dot-duel/)
├── frontend/                  # Next.js 15 + React 19 + TS + Tailwind v4 + Zustand + Framer Motion
│   ├── src/app/
│   │   ├── page.tsx           # Launcher & setup (local / AI / online rooms, presets, custom 3-30, themes)
│   │   ├── play/page.tsx      # Focused local/AI arena with Canvas board & collapsible dashboard
│   │   ├── room/[code]/page.tsx # Online multiplayer WebSocket room & invite link flow
│   │   ├── history/page.tsx   # Merged local + DB match history & replay launcher
│   │   ├── leaderboard/page.tsx # Global leaderboard & stats
│   │   ├── globals.css        # CSS theme tokens for neon-dark, light, arcade, notebook
│   │   ├── layout.tsx         # Fonts (Space Grotesk + JetBrains Mono) + ThemeHydrator
│   │   └── manifest.ts        # Web App Manifest
│   ├── src/components/
│   │   ├── BoardCanvas.tsx    # High-DPI DPR HTML5 Canvas engine (pan/zoom/pinch/keys/animations)
│   │   ├── PlayerScorecards.tsx # Active glowing scorecards + territory bar + turn timer
│   │   ├── GameSidebar.tsx    # Collapsible stats & controls rail / mobile drawer
│   │   ├── VictoryModal.tsx   # Confetti celebration, stats, rematch/replay actions
│   │   ├── ReplayModal.tsx    # Move-by-move replay player with scrubber & speed control
│   │   ├── ConfirmModal.tsx   # Unfinished-match abandon/restart dialog
│   │   ├── Header.tsx         # Minimal nav, logo, theme switcher, sound toggle
│   │   └── ThemeHydrator.tsx  # Restores persisted preferences on mount
│   ├── src/lib/
│   │   ├── gameEngine.ts      # Pure UI-independent Uint8Array engine (O(1) box checks)
│   │   ├── aiEngine.ts        # Easy, Medium, Hard, Expert (chain + double-cross) AI
│   │   ├── constants.ts       # Board presets, color palette, themes, helpers
│   │   ├── sound.ts           # Web Audio synthesizer + safe haptics wrapper
│   │   ├── storage.ts         # Versioned localStorage autosave, history, prefs, tokens
│   │   ├── api.ts             # Typed REST & WebSocket base URL helpers
│   │   └── __tests__/gameEngine.test.ts
│   ├── src/store/useGameStore.ts # Zustand state manager
│   └── src/types/game.ts      # Shared domain types
├── backend/                   # FastAPI + Astral uv + SQLAlchemy 2 + Pydantic v2 + psycopg3
│   ├── app/
│   │   ├── main.py            # FastAPI entrypoint, CORS, DB lifespan
│   │   ├── config.py          # pydantic-settings + Render/Neon Postgres URL normalization
│   │   ├── database.py        # SQLAlchemy engine & SessionLocal
│   │   ├── models.py          # MatchRecord & PlayerStat ORM models
│   │   ├── schemas.py         # Pydantic v2 API validation schemas
│   │   ├── persistence.py     # Atomic match save & leaderboard aggregation
│   │   ├── game_engine.py     # Pure Python authoritative O(1) engine
│   │   ├── room_manager.py    # Asyncio-locked WS rooms, tokens, reconnect, timers, rematch
│   │   └── routers/           # health.py, rooms.py, matches.py
│   └── tests/                 # test_game_engine.py, test_api_and_ws.py
├── docs/                      # ARCHITECTURE.md, API_PROTOCOL.md, DEPLOYMENT.md
├── render.yaml                # Render Blueprint (no Docker)
├── .env.example
├── README.md
└── PROJECT_STATUS.md
```

## Critical Invariants (Do Not Break)
1. **Board Representation** (`N × N` dots, `3 ≤ N ≤ 30`):
   - `hLines`: length `N * (N - 1)`, index `row * (N - 1) + col`
   - `vLines`: length `(N - 1) * N`, index `row * N + col`
   - `boxes`: length `(N - 1)^2`, index `row * (N - 1) + col`
   - On every move, inspect **only the 1 or 2 adjacent boxes** using incremental `boxEdgeCounts`.
   - **Same-color square rule (active across all modes):** When a box hits 4 drawn edges, it is filled, awards `+1` point, and grants an extra turn **ONLY if all 4 sides belong to the same player** (`boxUniformOwner === mover`). Mixed-color closed squares stay unfilled (`boxes[i] = 0`) and award `0` points.
   - Keep `backend/app/game_engine.py` and `frontend/src/lib/gameEngine.ts` mathematically identical.
2. **No Docker**: Never introduce a `Dockerfile` or `docker-compose.yml`. Use native `uv` (Render) and Next.js (Vercel).
3. **No Board-Wide React Re-renders**: Keep panning, zooming, hover preview, line-draw animations, and box capture animations inside `BoardCanvas.tsx` refs and `requestAnimationFrame` (idle = 0% CPU).
4. **Authoritative Backend**: Online moves are strictly validated server-side with `player_token` + per-room `asyncio.Lock` + `current_player` check + bounds/duplicate checks.
5. **Relative `.ts` Extensions in Pure Libs**: `gameEngine.ts` and `aiEngine.ts` import sibling `.ts` files with extensions so Node 22 `--experimental-strip-types` tests run with zero bundler overhead (`allowImportingTsExtensions: true` is set in `frontend/tsconfig.json`).

## Common Commands
### Backend
```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
uv run pytest -v
```
### Frontend
```bash
cd frontend
npm install
npm run dev          # http://localhost:3000
npm run typecheck
npm test
npm run lint
npm run build
```

## Testing Notes
- Backend tests run against an isolated temp SQLite database (`dot_duel_test_suite.db`) configured in `test_api_and_ws.py`.
- Note for Starlette `TestClient`: do not nest a third `websocket_connect()` inside two open `websocket_connect()` context managers (causes sync portal deadlock in `TestClient`; real Uvicorn handles concurrent sockets natively).
- For production Postgres, set `DATABASE_URL` to a `postgresql://` or `postgres://` connection string; `config.py` normalizes it to `postgresql+psycopg://`.
