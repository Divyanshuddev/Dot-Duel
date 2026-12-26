# Dot Duel — Architecture

## Overview

Dot Duel uses a decoupled monorepo architecture where **offline local/AI play runs 100% client-side** in Next.js, while **online multiplayer rooms, match archival, replays, and leaderboards** run through a FastAPI + WebSocket backend backed by PostgreSQL.

```
┌──────────────────────────────────────────────────────────┐
│                 Frontend (Vercel / Next.js)              │
│  App Router Pages (/, /play, /room/[code], /history,     │
│                    /leaderboard)                         │
│  Zustand Store ──► gameEngine.ts (Uint8Array, O(1))      │
│               ──► aiEngine.ts (Easy/Med/Hard/Expert)     │
│               ──► storage.ts (localStorage autosave)     │
│  BoardCanvas.tsx (High-DPI Canvas, DPR, rAF animations)  │
└──────────────────────────┬───────────────────────────────┘
                           │ REST (JSON) + WebSocket (Deltas)
┌──────────────────────────▼───────────────────────────────┐
│              Backend (Render / FastAPI + uv)             │
│  RoomManager (per-room asyncio.Lock, tokens, timers)     │
│  game_engine.py (authoritative O(1) validation)          │
│  persistence.py (atomic MatchRecord + PlayerStat writes) │
└──────────────────────────┬───────────────────────────────┘
                           │ SQLAlchemy 2 + psycopg3
┌──────────────────────────▼───────────────────────────────┐
│              PostgreSQL (Render / Neon)                  │
│  matches (with compact moves_json for full replay)       │
│  player_stats (win/loss/draw, streaks, boxes captured)   │
└──────────────────────────────────────────────────────────┘
```

## Game Engine Data Model

For an $N \times N$ dot grid ($3 \le N \le 30$), with $B = N - 1$:

| Collection | Formula | Index | Values |
|---|---|---|---|
| Horizontal edges `hLines` | $N \times (N - 1)$ | `r * B + c` | `0` empty, `1` P1, `2` P2 |
| Vertical edges `vLines` | $(N - 1) \times N$ | `r * N + c` | `0` empty, `1` P1, `2` P2 |
| Box ownership `boxes` | $(N - 1)^2$ | `r * B + c` | `0` open, `1` P1, `2` P2 |
| Side counters `boxEdgeCounts` | $(N - 1)^2$ | `r * B + c` | `0..4` sides drawn |

On every valid move:
- Horizontal edge `(r, c)` inspects only `(r - 1, c)` (if `r > 0`) and `(r, c)` (if `r < B`).
- Vertical edge `(r, c)` inspects only `(r, c - 1)` (if `c > 0`) and `(r, c)` (if `c < B`).
- Complexity per move: **$O(1)$**.

## Rendering Performance (20×20 and 30×30)

`BoardCanvas.tsx` uses a high-DPI HTML5 `<canvas>` rather than hundreds/thousands of SVG or DOM nodes:
- **Empty guide lines** are batched into a single `beginPath()` / `stroke()`.
- **Committed lines** are batched once per player (`2` draw calls total, excluding active animations).
- **Dots** are batched into a single `fill()` path.
- **Camera pan/zoom/pinch** and **line/box/badge animations** live inside refs and sleep when idle (`0%` CPU between moves).
- On mobile viewports (`< 640px`), large grids maintain comfortable touch target spacing (`~34px+`) with smooth panning and pinch-to-zoom instead of shrinking dots to unusable sizes.

## AI Strategy Levels

1. **Easy**: Uniform random selection across valid moves.
2. **Medium**: Captures 2-box moves first, then 1-box moves, otherwise random.
3. **Hard**: Captures immediately, otherwise chooses safe moves (never lifts a box from 2 → 3 sides); when forced, simulates chain length and concedes the shortest chain.
4. **Expert**: Strategic chain analysis plus classic **double-cross (hard-hearted handout)** endgame play: when no safe moves remain and only 2 boxes remain in the active open chain with ≥ 3 uncaptured boxes left elsewhere, plays the far outer edge to leave 2 boxes to the opponent and force them to open the next chain.
