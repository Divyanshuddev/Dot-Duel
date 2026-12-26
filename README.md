# Dot Duel — Multiplayer Dots & Boxes

A retro-futuristic, responsive **Dots & Boxes** strategy arena supporting **3×3 to 30×30** dot grids, offline-capable local pass-and-play, 4-level computer AI, real-time WebSocket online rooms with reconnection and optional turn timers, PostgreSQL-backed match history, move-by-move replay, and global leaderboards.

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS v4, Framer Motion, Lucide React, Zustand (deploys on **Vercel**)
- **Backend:** Python 3.12, FastAPI, Astral `uv`, WebSockets, SQLAlchemy 2, Pydantic v2, PostgreSQL via `psycopg3` (deploys on **Render**, no Docker)

## Features

- **Exact Dots & Boxes rules:** Horizontal/vertical adjacent dot connections only (no diagonals), single & double-square captures, extra turns, win/draw detection, and $O(1)$ adjacent-box updates.
- **Board sizes:** Presets for `3×3` (4 sq / 12 lines), `5×5` (16 / 40), `10×10` (81 / 180), `15×15` (196 / 420), `20×20` (361 / 760), plus custom slider from **`3×3` to `30×30`** (841 / 1,740).
- **High-DPI Canvas renderer:** Batched rendering for smooth 60fps gameplay on 20×20 and 30×30 grids, click-between-dots **and** two-dot tap interaction, hover preview, animated lines and box captures, recent-move highlight, `+2!` pop badges, zoom/pan/pinch-to-zoom, fullscreen, automatic fitting, and mobile touch-target preservation.
- **Game modes:**
  - **Local Multiplayer:** Pass-and-play with custom player names & 8 selectable colors, pause/resume, undo, and `localStorage` autosave.
  - **Player vs Computer:** `Easy` (random), `Medium` (captures), `Hard` (safe moves & shortest chain handout), `Expert` (chain analysis + double-cross endgame).
  - **Online Multiplayer:** Private 6-character room codes, shareable `/room/[code]` invite links, authoritative server validation, anti-cheat tokens, disconnect/reconnect recovery, live presence indicators, optional turn timers (`15s` / `30s` / `60s`), and rematch handshake with alternating starting player.
- **Themes & feedback:** `Neon Dark`, `Light Studio`, `Retro Arcade`, and `Notebook` themes, plus optional Web Audio sound effects and haptic vibration.
- **Keyboard navigation:** Arrow keys / `WASD` move cursor, `O` toggles horizontal/vertical (`H`/`V`), `Enter`/`Space` draws, `+`/`-` zoom, `R`/`0` reset fit, `F` fullscreen, `P` pause/resume, `Z`/`U` undo, `M` mute.
- **History, Leaderboard & Replay:** Local + PostgreSQL merged match archive, personal stats, ranked leaderboard, and full interactive move-by-move replay viewer (`0.5×`–`4×` speed + scrubber).

## Project Structure

```
dot-duel/
├── frontend/          # Next.js App Router app (Vercel)
├── backend/           # FastAPI + WebSocket API managed by uv (Render)
├── docs/              # Architecture, API/WS protocol, and deployment guides
├── render.yaml        # Render native Python + Postgres blueprint (no Docker)
├── AGENTS.md          # Continuity guide for Antigravity IDE / Codex
├── PROJECT_STATUS.md  # Phase progress and verification record
├── .env.example       # Environment variable template
└── .gitignore
```

## Quick Start (Local Development)

### 1. Backend (FastAPI + uv)
```bash
cd backend
uv sync
# Optional: set DATABASE_URL=postgresql://... (defaults to sqlite:///./dot_duel.db locally)
uv run uvicorn app.main:app --reload --port 8000
```
Health check: `http://localhost:8000/api/health`

### 2. Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000`.

> Local and Computer modes work offline immediately even without starting the backend.

## Testing

```bash
# Backend unit & WebSocket integration tests
cd backend && uv run pytest -v

# Frontend typecheck, engine/AI tests, lint, and production build
cd frontend && npm run typecheck && npm test && npm run lint && npm run build
```

## Documentation

- [docs/ARCHITECTURE.md](file:///home/divyanshu/Code/Dot%20Duel/docs/ARCHITECTURE.md)
- [docs/API_PROTOCOL.md](file:///home/divyanshu/Code/Dot%20Duel/docs/API_PROTOCOL.md)
- [docs/DEPLOYMENT.md](file:///home/divyanshu/Code/Dot%20Duel/docs/DEPLOYMENT.md)
- [AGENTS.md](file:///home/divyanshu/Code/Dot%20Duel/AGENTS.md)
- [PROJECT_STATUS.md](file:///home/divyanshu/Code/Dot%20Duel/PROJECT_STATUS.md)
