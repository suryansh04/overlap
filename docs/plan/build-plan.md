# Build plan

Spec: `docs/superpowers/specs/2026-12-06-proofr-cold-email-design.md`. Rules: `CLAUDE.md`.
Deadline: Monday 7 December 2026, 6 PM IST. Aim to finish building by 2 PM to leave time for the doc and the form.

**How each step works:** Claude builds the step, runs it (build, type check, script run), then stops and lists what to check. The user checks it in the product or in Supabase. The next step starts only after the user says yes. Commit after each approved step (Conventional Commits, no Claude attribution).

## Step 0: accounts and keys (user, about 30 min)

Create these and put the keys in `backend/.env` (never in chat if avoidable, never in git):

| Service | What we need |
|---|---|
| Supabase | New project: URL, anon key, service role key, database connection string, JWT secret |
| Groq | API key (free) |
| OpenRouter | API key (free models), fallback only |
| Firecrawl | API key (free plan) |
| MyEmailVerifier | API key (free, 100 checks/day) |
| Demo sender | A Gmail account for the app with a 16-character app password (SMTP) |
| GitHub | Empty repo for the project |
| Render, Vercel, UptimeRobot | Accounts only; used in step 12 |

## Step 1: project skeleton

- `git init`, `.gitignore` (env files, venv, node_modules, `data/raw/`).
- `backend/`: FastAPI app with `/health`, `config.py` (pydantic-settings reading `.env`), `pyproject.toml`, `.env.example`.
- `frontend/`: Vite + React + TS + Tailwind, Watermelon UI set up through the shadcn registry, Instrument Serif + Inter fonts, `.env.example`.
- **You check:** `uvicorn` shows `{"status":"ok"}` at `/health`; `npm run dev` shows a blank styled page.

## Step 2: database

Alembic migrations with raw SQL, run against Supabase:
1. Extensions (`pg_trgm`) and enums.
2. Lookup tables: `organizations`, `institutions`, `skills`, `entity_aliases`.
3. Shared tables: `sources`, `startups` (with `search_tsv`), `people`, `educations`, `experiences`, `person_skills`, `email_candidates`, `email_checks`, `domain_checks`; view `person_best_email`.
4. User tables: `profiles`, `user_educations`, `user_experiences`, `user_skills`, `match_runs`, `matches`, `threads`, `messages`, `thread_events`, `gmail_accounts`.
5. RLS policies on user tables; stage-change trigger on `thread_events`.
6. Function `rank_people(user_id, weights)`.
- **You check:** all tables, the view and the function appear in the Supabase table editor; inserting a bad stage jump in `thread_events` is refused.

## Step 3: startup data (CLI)

- `python -m app.cli sync`: yc-oss → India startups in the DB.
- `python -m app.cli shortlist`: rules → `data/shortlist.csv` with a `keep` column.
- **You:** mark keep / drop in the CSV (about 15 min).
- `python -m app.cli shortlist --apply`: saves your choices and reasons.
- **You check:** `startups` has the kept companies with correct `selection` values.

## Step 4: founder data (CLI)

- `scrape`: YC company pages → `people` + `sources` (2 s between requests).
- `enrich`: Firecrawl the About/Team page only for thin profiles.
- `extract`: LLM pulls educations, experiences and skills with evidence quotes; names matched through `entity_aliases`.
- **You check:** open 5 founders in Supabase; their schools, employers and skills match their YC bios, each with a quote.

## Step 5: founder emails (CLI)

- `resolve-emails`: MX check, catch-all probe per domain, pattern guesses, verifier with early stop; free steps for everyone, verifier on the top 30 to 40 founders.
- Prints a summary: verified / best guess / not found / checks used.
- **You check:** the summary numbers, and a few rows in `person_best_email`.

## Step 6: backend API

- Supabase JWT check as a FastAPI dependency.
- `/profile`: resume upload (private storage) → text → LLM facts with evidence; onboarding answers; edit facts.
- `/people`: ranked list (calls `rank_people`), search and filters; `/people/{id}`: dossier.
- `/drafts`: pick facts → LLM paragraph → validator → retry → template fallback; edit and save.
- `/send`: demo sender (recipient forced to the user's own email); moves the thread to `contacted`.
- `/pipeline`: list threads by stage, move stage, notes, next step, meeting date.
- `/dashboard`: ready to send, sent count, activity by day.
- **You check:** in Swagger (`/docs`) with your token: upload a resume, get ranked people, generate a draft, send a test to yourself, move a stage.

## Step 7: app shell and auth

- Router, Supabase sign up / sign in pages, protected routes, side nav like Mapped (Dashboard, People, Pipeline, Messages, Settings), light and dark theme.
- **You check:** sign up, sign in, sign out; nav works.

## Step 8: landing page

- Generate the dithered sky hero image (2 to 3 options to choose from).
- Hero with serif headline and one italic word, "how it works" in 3 steps, "the data" section with real counts, footer; "waking the server" state.
- **You check:** looks right on laptop and phone.

## Step 9: onboarding

- Stepper: upload resume → "What we read" panel (edit or remove facts) → questions (where you grew up, target roles, interests) → finish to People.
- **You check:** your own resume is read correctly.

## Step 10: People

- Table view: rank, person, role, startup, batch, location, university, connection; filters, search, checkboxes, "Draft emails", "N suggested today → Start".
- Dossier view: list left, profile right (shared facts, experience and education timelines, startup card, email badge, LinkedIn link).
- **You check:** the ranking makes sense for your profile; the reasons are true.

## Step 11: Messages, Pipeline, Dashboard

- Messages: Drafts / Outbox, editor with evidence panel, regenerate, save, send, send-and-next.
- Pipeline: kanban Contacted / Replied / Meeting set / Completed; move cards; next step, due date, meeting date.
- Dashboard: ready to send, emails sent, activity heatmap, shortcuts.
- Settings: email template, which sender is in use (Gmail for Google sign-in users, demo otherwise), `ALLOW_REAL_SEND=false`.
- **You check:** draft → edit → send to yourself → card in Pipeline → heatmap updates.

## Step 12: deploy

- Render (backend, env vars), Vercel (frontend, env vars), Supabase auth redirect URLs (also in the Google OAuth client), UptimeRobot on `/health`.
- Google OAuth app: add a `/privacy` page, put the Vercel homepage and privacy URLs on the Branding page, add the Vercel URL to the client, then Publish app (until then it stays in Testing with test users).
- **You check:** the full flow on the hosted links, from a fresh account.

## Step 13: write-ups

- README: what it is, stack, setup steps, env vars, CLI commands, links.
- Methodology Google Doc with the 9 headings in order (draft written here, you paste into Google Docs).
- Form note: startup count, sourcing, email finding and checking, cost per 1,000 founders.
- **You check:** read both; then submit the form.

## If time runs short (cut in this order)

1. Sending through Gmail (keep the demo sender for everyone).
2. Firecrawl enrichment (YC bios only).
3. Dashboard heatmap (keep the counts).
4. Dossier view (keep the table with a side drawer).
