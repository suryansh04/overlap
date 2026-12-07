# Overlap

A cold-email tool for job seekers writing to founders of Indian startups (YC and recently funded). You add your background, Overlap ranks founders by what you genuinely share with them (a school, an employer, skills, interests, a city), shows each founder's profile with sources, writes a short personal email from facts it can prove, and tracks every conversation from first email to coffee chat.

Sending is a demo: every email goes to **your own inbox**, never to a founder. The server picks the recipient, so nothing in the browser can change it.

## What is in the database

| | |
|---|---|
| Indian YC startups loaded | 165 (active, India), 69 kept by the shortlist rules |
| Funded Indian startups added | 12, hand-picked from funding news (named round, a news report or the company's own announcement, India base) |
| Founders | 151, of which 132 have schools, employers or skills extracted with a quote from a source page |
| Founder emails | 59 verified, 79 unconfirmed (company accepts every address), 13 none |

## How it works

1. **Startups:** `sync` loads active Indian YC companies from the public yc-oss dataset; `shortlist` applies rules (team size, batch year, tech focus) and a manual keep/drop CSV.
2. **Founders:** `scrape` reads each YC company page; `enrich` and `research` add the company's About page, launch posts and Hacker News; `extract` asks a free open-weight model for schools, employers and skills, and keeps a fact only if its quote really appears in the source.
3. **Emails:** `resolve-emails` looks for published addresses and public GitHub commit emails, checks MX records, detects catch-all domains, guesses the usual patterns and verifies a sample with MyEmailVerifier (free plan).
4. **Users:** the resume is read twice over, once by the AI and once by code (the skills section and job titles), so no listed skill is lost. The user checks and edits every fact on the "What we read" screen.
5. **Ranking:** one SQL function (`rank_people`) scores every founder by shared schools, employers, skills, interests, city, hiring and role fit, and keeps each reason with its points.
6. **Drafts:** the AI writes only the middle paragraph, from the shared facts and the startup's one-liner. Code rejects names that are not in the facts, filler words and anything about the sender, retries with the reasons, then falls back to a plain template. The intro, ask and sign-off are the user's own text.

## Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, motion, React Router, Supabase JS (sign-in). Hosted on Vercel.
- **Backend:** FastAPI, SQLAlchemy 2, Alembic (raw SQL migrations), httpx, pypdf. Hosted on Render (free).
- **Database and auth:** Supabase Postgres (`pg_trgm`, row-level security) and Supabase Auth (Google or email and password).
- **AI:** Groq free tier (open-weight models), OpenRouter free models as backup. Only free models are allowed; the server refuses to start otherwise.

## Run it locally

Backend (Python 3.11+):

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate        # macOS/Linux: source .venv/bin/activate
pip install -e .
cp .env.example .env          # fill in the values
alembic upgrade head
uvicorn app.main:app --port 8000
```

Frontend (Node 20+):

```bash
cd frontend
npm install
cp .env.example .env          # fill in the values
npm run dev                   # http://localhost:5173
```

## Environment variables

Backend (`backend/.env`): `DATABASE_URL` (Supabase session pooler), `SUPABASE_URL`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `BREVO_API_KEY` and `DEMO_SENDER_EMAIL` (the demo sender: Brevo's free email API, since Render's free plan blocks SMTP), `FRONTEND_URL`. The data commands also need `FIRECRAWL_API_KEY` and `EMAIL_VERIFIER_API_KEY`.

Frontend (`frontend/.env`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_API_URL`.

Keys live only in these files (git-ignored) and in the hosting dashboards.

## Data commands

Run from `backend/`, in this order:

```bash
python -m app.cli sync
python -m app.cli shortlist            # writes data/shortlist.csv to review
python -m app.cli shortlist --apply    # saves the keep/drop choices
python -m app.cli scrape
python -m app.cli import-funded          # the hand-picked funded startups in data/funded_startups.csv
python -m app.cli enrich                 # add --funded to research only the funded startups
python -m app.cli research
python -m app.cli extract
python -m app.cli resolve-emails --verify 40
python -m app.cli rerank                 # rank again for every user, so new founders show up
```

## Deploy

- **Backend:** `render.yaml` describes the Render service (root `backend`, health check `/health`). Set the environment variables in the Render dashboard.
- **Frontend:** import `frontend` in Vercel; `vercel.json` sends every path to the app. Set the three `VITE_` variables.
- **Supabase Auth:** add the Vercel address to the Site URL and redirect URLs, and to the Google OAuth client.
- **UptimeRobot:** ping `/health` every 5 minutes so the free Render server does not fall asleep.

## Decisions

Important choices and their trade-offs are in [DECISION.md](DECISION.md). The design spec is in `docs/superpowers/specs/`.
