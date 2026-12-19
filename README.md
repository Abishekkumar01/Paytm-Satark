# Paytm Satark — Aware. Assured. Always.

A trust-first, conversational money companion for women micro-merchants, built for Paytm's **Cross-Cutting Plays**
(Trust as a Product Feature · Conversations, Not Screens · The Underserved Segment). Concept demo, synthetic data,
not an official Paytm product.

- **Why it exists, the features and the demo script:** [docs/PITCH.md](docs/PITCH.md)
- **The full contract (API, types, design system):** [docs/SPEC.md](docs/SPEC.md)
- **Development log:** [docs/DEV_LOG.md](docs/DEV_LOG.md) records every prompt, decision and change.

## Run it (Windows)

**Easiest: double-click `Paytm Satark - START.bat`** (also on the Desktop). In ~1 minute it starts everything, makes a
public link, waits until the link really works, copies it to the clipboard and opens it. Keep that window open during
the demo: it keeps the laptop awake and restarts the API / web by itself if they stop. Press **Q** in it (or
double-click `Paytm Satark - STOP.bat`) to stop everything. Connect FortiClient VPN first for live voice.

Manual commands:

```powershell
# one time
powershell -ExecutionPolicy Bypass -File scripts\setup-all.ps1

# every time (connect FortiClient VPN first for live voice: ..\Full Duplex Architecture Framework Plug and Play\docs\VPN.md)
powershell -ExecutionPolicy Bypass -File scripts\start-all.ps1                  # on this laptop only
powershell -ExecutionPolicy Bypass -File scripts\start-all.ps1 -Share           # + a public link to send (printed as PUBLIC LINK)
powershell -ExecutionPolicy Bypass -File scripts\start-all.ps1 -Share -Rebuild  # after code changes
powershell -ExecutionPolicy Bypass -File scripts\stop-all.ps1                   # stops everything incl. the public links
```
Options: `-NoVoice` skip voice · `-Dev` hot reload · `-NoBrowser` don't open a tab.
The public link is a free Cloudflare quick tunnel: it is new on every `-Share` run and works only while this laptop
(and the VPN, for voice) stays on. One build serves both localhost and the public link: the page reads the current
public API/voice URLs from `logs/public-urls.json` at runtime (`/runtime-config`), so a new link needs no rebuild.

| What | URL |
|---|---|
| Customer app (phone-first; open DevTools device mode, or use a phone on the same machine) | http://localhost:3100 → Enter demo |
| Trust Desk (support console) | http://localhost:3100/console |
| Audit & error log viewer (search by `ERR-` / `AUD-` / `REQ-` id) | http://localhost:3100/console/audit |
| API health | http://localhost:8020/api/health |
| Voice bridge health | http://localhost:8200/health |

Port 3000 is used by another app on this machine, so Satark's web app runs on **3100**.
Reset the demo at any time with **Me → Refresh my data** or `POST /api/demo/reset`.

## Architecture

```
Browser ── Next.js 15 (React 19, Tailwind v4, motion, Recharts, vaul) ── :3100
   │ REST + WebSocket events                     │ full-duplex audio (always-open mic, barge-in)
   ▼                                             ▼
Satark API — FastAPI :8020  ◄── brain (HTTP) ── FDX bridge :8200 → engine :8270 → voice :8244
  rules: tat · finance · savings (Monte Carlo) · credit · scam · golden_hour · insurance (BM25)
  brain: closed-intent router (EN + romanised HI/KN + scripts) · read-back + "yes" for actions
  ai:    sovereign qwen gateway (intent fallback, extraction, plain words) with rule fallback
  audit: AUD-/ERR-/REQ- ids → backend/logs/*.jsonl + DB → /console/audit
  db:    SQLite (DATABASE_URL → Postgres)
```

The full-duplex framework in `../Full Duplex Architecture Framework Plug and Play` is used **unchanged**. Satark
plugs in through the framework's own contract: `FDX_BRAIN=http` pointed at `/api/voice_turn`, plus our domain pack
in `voice/pack.json`. The launcher sets these as environment variables, so the framework's `env/fdx.env` is never
edited.

## Tests (all run on 19 Dec 2026)

| Command | What it proves | Result |
|---|---|---|
| `backend\.venv\Scripts\python -m pytest -q` (in `backend`) | rules engines, EMI maths, Monte Carlo, scam detector, brain flows, isolation, transitions, WebSocket, error envelope | 72 / 72 |
| `<framework>\.venv\Scripts\python tests\e2e.py --offline` | the voice engine on this machine: turn-taking, barge-in (0.2 s), mute, stop, holding phrases | 25 / 25 |
| `<framework>\.venv\Scripts\python scripts\voice_integration_test.py` | the voice stack **with Satark's brain**: spoken answer + captions, rights card, voice drives the screen, read-back → yes → case, scam card | 16 / 16 |
| `node scripts\qa-tool\flow.mjs` (servers running) | real browser: chat → rights → read-back → Yes → case; agent resolves → customer screen updates live; txn reversed + compensation | 9 / 9 |
| `node scripts\qa-tool\shoot.mjs` | screenshots of every screen at phone and desktop size into `qa/` | — |

## Logs: find any error by its id

Every API response carries `X-Request-Id`. Every error body carries `error.id` (`ERR-yyyymmdd-XXXXXXXX`), and the UI
shows that id in its toasts and error cards. To find one, search for it:

- in the app: `/console/audit` → paste the id
- on disk: `backend/logs/errors.jsonl` (with the stack trace) and `backend/logs/audit.jsonl` (every action, chat and voice turn)
- service logs: `logs/` (api, web, launcher); voice engine: `<framework>/logs/engine.log`

## Honest limits

- **Voice speaks English**, because the framework's TTS and ASR are English-only. Hindi speech is understood, and
  captions and cards follow the chosen language (en/hi/kn). Chat works fully in all three languages.
- **Live voice needs the office VPN** (FortiClient, gateway `10.48.242.4`). Without it, chat and every screen work,
  and the voice orb reports that it can't connect.
- **Data is synthetic, and the rules are illustrative.** The RBI TAT and Ombudsman rules are encoded from the 2019
  circular and the 2021 scheme, and must be checked against current RBI directions before any real use. Credit and
  insurance products are illustrative: no eligibility decisions and no offers.
