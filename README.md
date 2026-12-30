# viberooms

Fullstack local web app for vibe coders — quiet study rooms, livestreams, synced watch parties, opt-in setup sharing, focus stats, and an opt-in leaderboard.

Implements the **app-v5** full-surface design: one flat edge-to-edge surface with hairline dividers, raised skeuomorphic monitor tiles (subtle bezel, glass sheen, power LED, no stands), Fraunces + Geist + Geist Mono typography, and all 5 themes (**Dark**, **Night**, **Morning**, **Sunset**, **Sage**).

## Stack

- **Frontend**: React 19, TypeScript, Vite 6, React Router 7
- **Backend**: Node.js 24, Express 4, TypeScript (`tsx`), `ws` WebSocket server
- **Database**: SQLite via Node's built-in `node:sqlite` (`DatabaseSync`, WAL mode) with versioned migrations and an idempotent seed script (`data/viberooms.db`)
- **Validation & Auth**: `zod` input validation, `crypto.scryptSync` salted password hashes, HTTP-only DB-backed session cookies (`viberooms_session`), per-user API bearer tokens for token reporting
- **Realtime & Media**: WebSockets (`/ws`) for presence, chat, shared room timers, watch party playback sync, and WebRTC SDP/ICE signaling (`RTCPeerConnection`) for webcam/mic/screen sharing and host-to-viewer livestreams
- **Tests**: Vitest + Supertest (API/auth/visibility/leaderboard/watch-party tests) + Playwright E2E verification

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Run database migrations & seed demo data
npm run db:migrate
npm run db:seed

# 3. Development (API on :3000 + Vite HMR on :5173)
npm run dev

# OR Production build & single-server start (serves app + API + WS on :3000)
npm run build
npm start
```

Open **http://localhost:3000** in your browser.

## Demo Credentials

- **Email / Username**: `mira@viberooms.dev` (or `mira`)
- **Password**: `viberooms1234`
- **Demo API Token** (for `POST /api/tokens/report`): `viberooms_tok_mira_demo_2026`

You can also click **Demo login** on `/login` or create a fresh account at `/signup`.

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Run Express/WS backend + Vite dev server concurrently |
| `npm run build` | Build production Vite bundle (`dist/client`) and run `tsc --noEmit` |
| `npm start` | Start production server on `PORT` (default `3000`) |
| `npm run db:migrate` | Apply SQLite schema migrations to `data/viberooms.db` |
| `npm run db:seed` | Seed demo users, rooms, streams, watch parties, sessions & leaderboard |
| `npm test` | Run Vitest + Supertest API test suite |

## Browser Tests and Screenshots

The screenshot scripts use Playwright, which is not installed with the app dependencies. To run them, install Playwright and its Chromium browser with `npm install --no-save playwright` and `npx playwright install chromium`, then start the app and run `node scripts/e2e-and-shots-surface.mjs`.

This script expects the app on port 3100; `scripts/e2e-and-shots.mjs` expects port 3000. Screenshots are saved to `viberooms-shots/` or `viberooms-shots-legacy/`. Optional environment variables are `BASE_URL`, `SHOTS_DIR`, `CHROME_PATH` (use an existing Chrome or Chromium executable), and `PLAYWRIGHT_MODULE` (path to an existing Playwright installation).

## Token Usage Reporting API

Builders can report token usage from local scripts or agent hooks using their per-user bearer token (viewable/rotatable in **Settings → Privacy & sharing** or **Leaderboard → Report via API**):

```bash
curl -X POST http://localhost:3000/api/tokens/report \
  -H "Authorization: Bearer viberooms_tok_mira_demo_2026" \
  -H "Content-Type: application/json" \
  -d '{"tokens": 450000, "agent": "cursor", "project": "viberooms"}'
```

## Honest Scale & Scope Notes

- **Livestreams & Study Rooms WebRTC**: Both use peer-to-peer WebRTC signaled over the local `/ws` server (no paid TURN/SFU service). For livestreams, direct host-to-viewer WebRTC works well for small rooms (~5–15 viewers depending on broadcaster upload bandwidth). Scaling to hundreds of viewers requires an SFU or HLS/WHIP ingest (e.g., LiveKit, Cloudflare Calls/Stream, or MediaMTX).
- **Seeded Demo Participants**: Demo builders in study rooms, livestreams, and watch parties render as photo/terminal monitor tiles so the app feels alive locally; real logged-in users joining the same room/stream/party appear live via WebSockets and can exchange real WebRTC video/audio/screen streams and chat.
- **No External API Keys**: Everything (fonts, icons, avatars, SQLite DB, Web Audio ambient focus sounds) runs 100% locally with zero paid services or API keys.
