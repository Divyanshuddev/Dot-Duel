# Dot Duel — Deployment Guide (Vercel + Render, No Docker)

Dot Duel deploys natively without Docker:
- **Backend** → **Render** (Python Web Service + Render PostgreSQL)
- **Frontend** → **Vercel** (Next.js App Router)

## 1. Deploy Backend on Render

1. Push this repository to GitHub/GitLab.
2. In Render, choose **New → Blueprint** and select this repository. Render reads [render.yaml](file:///home/divyanshu/Code/Dot%20Duel/render.yaml):
   - Provisions PostgreSQL database `dot-duel-db`.
   - Provisions Python web service `dot-duel-api` (`rootDir: backend`).
   - Build command: `pip install uv && uv sync --frozen --no-dev`
   - Start command: `uv run uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1 --proxy-headers --forwarded-allow-ips='*' --ws-ping-interval 25 --ws-ping-timeout 25`
     - `--workers 1` keeps in-memory WebSocket rooms in a single process.
     - `--ws-ping-interval 25` keeps idle WebSocket connections alive through Render's load balancer.
   - Health check path: `/api/health` (returns HTTP `200` when Postgres responds, `503` while unavailable).
   - Bare service root `GET /` returns service metadata instead of `404`.
3. After your Vercel domain is live, configure these env vars on Render:
   - `CORS_ORIGINS`: exact Vercel production origin(s), comma-separated (trailing slashes are normalized automatically), e.g. `https://dot-duel.vercel.app`
   - `CORS_ORIGIN_REGEX` *(optional, for Vercel preview URLs)*: e.g. `^https://dot-duel(-[a-z0-9-]+)?\.vercel\.app$`
   - Both REST CORS **and** WebSocket `Origin` handshakes validate against `CORS_ORIGINS` + `CORS_ORIGIN_REGEX`.
4. Copy the Render HTTPS URL (e.g. `https://dot-duel-api.onrender.com`).

> Note: `init_db()` runs automatically on startup (with brief retries if Postgres is still finishing boot) and creates `matches` and `player_stats`. Both `postgres://` and `postgresql://` connection strings are normalized to `postgresql+psycopg://`, with `pool_pre_ping=True` and `pool_recycle=300`.
> Note on Render free tier: free Render PostgreSQL databases expire after 30 days, and free web services sleep after ~15 minutes of inactivity.

## 2. Deploy Frontend on Vercel

1. Import the repository in Vercel.
2. Set **Root Directory** to `frontend`.
3. Vercel uses [vercel.json](file:///home/divyanshu/Code/Dot%20Duel/frontend/vercel.json) (`npm ci` + `npm run build`) and security headers from [next.config.ts](file:///home/divyanshu/Code/Dot%20Duel/frontend/next.config.ts).
4. Add environment variables in **Vercel → Project Settings → Environment Variables**:
   - `NEXT_PUBLIC_API_URL` = `https://dot-duel-api.onrender.com` *(required for Online, History sync, and Leaderboard)*
   - `NEXT_PUBLIC_WS_URL` = `wss://dot-duel-api.onrender.com` *(optional — derived automatically from `NEXT_PUBLIC_API_URL` as `https://` → `wss://`)*
   - Apply to **Production** and **Preview** environments.
5. Deploy!
6. Return to Render and confirm `CORS_ORIGINS` matches the exact Vercel URL, then trigger a manual redeploy if you changed it.

## 3. Built-in Vercel + Render Production Safeguards

- **Missing env guard**: On a non-localhost Vercel domain with `NEXT_PUBLIC_API_URL` unset, the frontend skips broken mixed-content requests and displays clear setup guidance instead of failing silently.
- **Cold-start handling**: Switching to the **Online** tab automatically sends a warm-up ping (`GET /api/health`) and displays live status (`Connecting / waking Render server…` → `Multiplayer server ready`). API requests use a 45s timeout and retry once on transient `502`/`503`/`504` responses.
- **Offline resilience**: Local Multiplayer and Player vs Computer run 100% client-side in Next.js with self-hosted fonts and `localStorage` autosave, even while Render is sleeping.
- **Scaling note**: Active WebSocket rooms live in memory inside one Uvicorn worker (`--workers 1`). Horizontal scaling across multiple Render instances requires adding a Redis pub/sub adapter.

