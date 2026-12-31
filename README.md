# Zapply

Open-source agentic job apply. Self-hosted. BYO **Groq** + **Gemini** keys.

Phase 0–3 now: profile (+ resume parse), ATS discover, match scoring, resume tailor + honesty/PDF/diff, Playwright form fill with missing-answer bank + **approval-code submit gate**, tracker.

Inspired by Tsenta + Sorce. Self-hosted; you own keys + submissions.

## Quick start

```bash
cp .env.example .env
# set GROQ_API_KEY and/or GEMINI_API_KEY

# backend
cd backend
uv sync
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# web (other terminal; needs Node 22+, Vite 8 does not run on Node 21)
cd web
npm install
npm run dev
```

Open the origin in `ZAPPLY_PUBLIC_URL` (default http://localhost:5173). The public page is `/`. After sign-in, the workbench is `/app`. If that port is taken, run Vite on 5180 and set `ZAPPLY_PUBLIC_URL=http://127.0.0.1:5180`.

Create an account with email and password, then confirm the link. Without SMTP, the API log prints the link. Google sign-in appears when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. The first verified account inherits any profile and matches from before accounts existed. Each later account starts empty. Groq and Gemini keys saved in the profile belong to that account; host `.env` keys seed only the first account.

## Flow

1. Sign in, then edit **Profile** (or paste resume → Parse)
2. **Discover → Crawl** public ATS boards
3. **Score** matches (Groq/Gemini, heuristic fallback if no keys)
4. **Tailor** a job → **Review** diff → Approve → download PDF
5. **Fill** form (Playwright) → answer missing → **Submit** only with approval code

## API

| Method | Path | What |
|--------|------|------|
| GET | `/api/health` | Public liveness and catalog counts |
| POST | `/api/auth/signup` | Create an unverified account |
| POST | `/api/auth/verify` | Confirm email and start a session |
| POST | `/api/auth/login` | Email and password |
| GET | `/api/auth/google/start` | Begin Google sign-in |
| GET | `/api/me` | Signed-in account |
| GET/PUT | `/api/profile` | Candidate profile |
| POST | `/api/profile/parse-resume` | Paste text → structured profile |
| POST | `/api/discover/crawl` | Crawl seeded boards |
| GET | `/api/jobs` | List jobs + scores |
| POST | `/api/match/score` | Score unscored jobs |
| POST | `/api/jobs/{id}/tailor` | Tailor resume (`mode=off|honest|aggressive`) |
| GET | `/api/tailors` | List tailored materials |
| POST | `/api/tailors/{id}/approve` | Approve tailored resume |
| GET | `/api/tailors/{id}/pdf` | Download PDF |
| POST | `/api/jobs/{id}/fill` | Playwright fill (no submit) |
| GET | `/api/applies` | Fill sessions |
| POST | `/api/applies/{id}/answers` | Answer gaps + refill |
| POST | `/api/applies/{id}/submit` | Submit with `approval_code` (one-shot; only from `ready_submit`) |
| POST | `/api/applies/{id}/resolve` | Human verdict on `unconfirmed`/`submitting` (`{"submitted": bool}`) |
| GET | `/api/profile/readiness` | Blocking/recommended profile gaps |
| GET | `/api/batches/candidates` | Scored jobs with no apply session yet |
| POST | `/api/batches` | Sequential batch `fill` or `submit` (submit needs per-job approval codes) |
| GET | `/api/batches/current` | Batch progress |
| POST | `/api/batches/current/cancel` | Stop after the current job |
| GET | `/api/applies/{id}/screenshot` | Fill/submit screenshot |
| GET/POST | `/api/applications` | Tracker |

```bash
# one-shot checks
cd backend
uv run python scripts/smoke.py
uv run python scripts/smoke_tailor.py
uv run pytest                          # unit + browser e2e on local Lever/Ashby-style fixtures
```

## Notes

- Uses public ATS board APIs (no LinkedIn login bots).
- Crawl alone needs no LLM keys. Scoring prefers Groq; falls back to Gemini or heuristics.
- Domain routes need a session cookie. Unsafe requests also need `X-Zapply-Csrf: 1` and a matching Origin.
- Jobs and companies are shared. Profiles, matches, tailors, applies, traces, and LLM keys are per account.
- You are responsible for employer site ToS when applying.
