<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.png">
  <img alt="Overlap: cold emails to startup founders, built on real common ground" src=".github/assets/banner-light.png" width="100%">
</picture>

<br>

![React 19](https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react&logoColor=61dafb)
![Vite](https://img.shields.io/badge/Vite-646cff?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-0b1120?style=flat-square&logo=tailwindcss&logoColor=38bdf8)
![FastAPI](https://img.shields.io/badge/FastAPI-009485?style=flat-square&logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-1c1c1c?style=flat-square&logo=supabase&logoColor=3ecf8e)
![Groq](https://img.shields.io/badge/Groq-open--weight_models-f55036?style=flat-square)
![Vercel](https://img.shields.io/badge/Vercel-000?style=flat-square&logo=vercel&logoColor=white)
![Render](https://img.shields.io/badge/Render-46e3b7?style=flat-square&logo=render&logoColor=000)

**[Live app](https://overlap-outreach.vercel.app)** · **[How it works](#how-it-works)** · **[Run locally](#run-locally)**

</div>

<br>

Overlap helps a job seeker write cold emails to founders of Indian startups. Upload your resume, and Overlap ranks 144 founders (from YC and from recent funding news) by what you genuinely share with them: a school, an employer, skills, an interest, a city. Every shared school, employer and skill comes with the founder's own words and a link to where they were found. Pick founders, and Overlap writes a short email from those facts only; you edit it, send it, and track the conversation from first email to coffee chat.

Sending is a demo: every email goes to **your own inbox**, never to a founder. The server picks the recipient, so nothing in the browser can change it.

<p align="center">
  <img src=".github/assets/hero.jpg" alt="The Overlap homepage: cold emails built on real common ground" width="100%">
</p>

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <img src=".github/assets/people.png" alt="A founder's profile with what you have in common, each fact quoted with its source">
      <h3>Founders ranked by what you share</h3>
      A table or a profile view of every founder, ranked for you. "What you have in common" lists each shared school, employer, skill, interest and city, with the founder's own words and a source link, so you can check it before you write.
    </td>
    <td width="50%" valign="top">
      <img src=".github/assets/messages.png" alt="A draft email next to the facts it was built from">
      <h3>Emails built only from facts</h3>
      The AI writes one paragraph and the subject; your intro, ask and sign-off come from Settings. Beside each draft you see the facts it may use and the founder's email, marked Verified or Unconfirmed. Drafts save as you type.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src=".github/assets/tracker.png" alt="The Tracker board with Contacted, Replied, Meeting set and Completed columns">
      <h3>A Tracker for every conversation</h3>
      Contacted, Replied, Meeting set, Completed. Drag a card or use its menu, add a next step with a due date, a meeting time and notes, and see the history. Moving a card back asks first.
    </td>
    <td width="50%" valign="top">
      <img src=".github/assets/what-we-read.png" alt="The onboarding step that shows the schools and jobs read from the resume, each with its quote">
      <h3>A resume you can check</h3>
      Upload a PDF (up to 5 MB). It is read twice: by the AI and by code (the skills section and job titles), so a listed skill is not lost. Every school, job and skill shows the line it came from, and you can remove or add any of them.
    </td>
  </tr>
</table>

Also: 10 suggested founders (your best matches you have not written to, at most two per startup), drafting up to 10 emails at once, a dashboard with your numbers, what is coming up and an activity map, filters for shared school or job, hiring, verified email and recently funded, <kbd>/</kbd> to search, and every page laid out for phone, tablet and laptop.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/architecture-dark.png">
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/architecture-light.png">
  <img alt="How Overlap works: you use the React app on Vercel, which signs you in with Supabase Auth and calls FastAPI on Render; FastAPI keeps your profile, ranking, drafts and Tracker in Supabase Postgres, asks Groq to read resumes and write one paragraph per email, and sends the demo email to your own inbox through Brevo. A data pipeline, run by hand, fills the database with startups, founders, facts and emails, each saved with its source." src=".github/assets/architecture-light.png" width="100%">
</picture>

1. **Collect.** A command-line pipeline loads the 165 active Indian YC startups from the public yc-oss dataset and keeps 69 by simple rules (a team of 5 to 500, a 2020 batch or later, a tech focus) and a manual keep/drop list. It adds 12 recently funded Indian startups, picked by hand from funding news: each has a named round, a news report or the company's own announcement, an India base and named founders. Founders come from each YC page; YC launch posts, Hacker News, web search (Firecrawl) and, for short bios, the company's About page add more about them. LinkedIn is not scraped.
2. **Extract facts.** An open-weight model on Groq pulls schools, employers and skills out of those pages, each with a quote. Code keeps a fact only if its quote really is in the page, and saves its source.
3. **Find emails.** For each founder, the first proof wins: an address published on a page about them, then an address in their public GitHub commits. Otherwise the company's domain is checked for mail (MX) and for accepting every address (catch-all); on a normal domain the usual patterns (first@, first.last@, …) are checked with MyEmailVerifier, within its free daily limit. On a catch-all domain no check can prove an address, so the most common pattern is shown as Unconfirmed. For the founders still left, work addresses found by hand in SignalHire are checked with the same verifier before they are loaded; personal addresses are never loaded.
4. **Rank.** One SQL function, `rank_people`, scores every founder for you: a shared school 30 points (plus 10 for the same degree or overlapping years), a shared employer 25, shared skills 5 each up to 20, an interest the startup works on 15, the same city 10, hiring 10, a role fit 5, and 3 more (not shown) for a verified email. Each reason is kept with its points, so every rank can be explained.
5. **Write.** The AI writes only the middle paragraph and the subject, from up to two shared facts and the startup's one-liner, each shown beside the draft with its source. Code rejects names that are not in the facts, filler words, anything about you and emails over 120 words; after three tries, a plain template built from the facts is used.
6. **Send.** Brevo delivers the email to the signed-in user's own address, with the founder's address shown in the subject.

| Founder data | |
| --- | --- |
| Startups | 77 with founders in the app: 66 of the 69 YC picks and 11 of the 12 recently funded ones |
| Founders | 144, all with an email, and 128 with schools, employers or skills quoted from a source |
| Emails | 63 verified (11 published, 6 from GitHub, 42 proved by the verifier, 4 from SignalHire) and 81 unconfirmed (no check can prove the address). 8 founders with no work email were removed |

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, React Router, TypeScript, Vite, Tailwind CSS 4, Motion, Lenis, Lucide icons, Instrument Serif and Inter |
| Backend | FastAPI, Pydantic, SQLAlchemy 2 with psycopg, Alembic (plain SQL migrations), httpx, pypdf, dnspython, PyJWT, Python 3.11+ |
| AI | `openai/gpt-oss-120b` on Groq's free tier, with two more Groq models and a free OpenRouter model as backups. The OpenRouter model must end in `:free`, or the server refuses to start |
| Founder data | yc-oss, YC company pages, Firecrawl, Hacker News search, GitHub commit search, DNS (MX) lookups, MyEmailVerifier, and SignalHire (by hand) |
| Database and auth | Supabase Postgres (row-level security, `pg_trgm`) and Supabase Auth (Google or email) |
| Email | Brevo's email API (Render's free plan blocks SMTP) |
| Hosting | Vercel (frontend), Render (API), UptimeRobot (keeps the free API awake) |

## Run locally

**You need:** Node.js 20.19+ or 22.12+, Python 3.11+, a [Supabase](https://supabase.com) project, a [Groq](https://console.groq.com) API key, and a [Brevo](https://www.brevo.com) API key to send the demo emails. The data commands also need [Firecrawl](https://www.firecrawl.dev) and [MyEmailVerifier](https://myemailverifier.com) keys.

**1. Sign-in.** In Supabase, turn on Email (and Google, if you want it) under Authentication, and add `http://localhost:5173/**` to the redirect URLs. Turn off "Confirm email" unless you set up your own SMTP: Supabase's built-in mail only reaches your project's team members.

**2. Backend.**

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate            # macOS and Linux: source .venv/bin/activate
pip install -e .
cp .env.example .env              # fill in the values below
alembic upgrade head              # tables, the ranking function and row-level security
uvicorn app.main:app --port 8000
```

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | The Supabase session pooler connection string |
| `SUPABASE_URL` | The Supabase project URL (used to check sign-in tokens) |
| `GROQ_API_KEY` | Your Groq API key |
| `OPENROUTER_API_KEY` | Optional backup: an OpenRouter key (free models only) |
| `BREVO_API_KEY` | Your Brevo API key, for the demo emails |
| `DEMO_SENDER_EMAIL` | The "From" address, confirmed as a sender in Brevo |
| `FRONTEND_URL` | The frontend's address, for CORS, e.g. `http://localhost:5173` |
| `FIRECRAWL_API_KEY` | Data commands only |
| `EMAIL_VERIFIER_API_KEY` | Data commands only (MyEmailVerifier) |

**3. Frontend.**

```bash
cd frontend
npm install
cp .env.example .env              # fill in the values below
npm run dev                       # http://localhost:5173
```

| Variable | What it is |
| --- | --- |
| `VITE_SUPABASE_URL` | The Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The Supabase publishable key |
| `VITE_API_URL` | The API address, e.g. `http://localhost:8000` |

**4. Founder data.** Run from `backend/`, in this order:

```bash
python -m app.cli sync                       # active Indian YC startups from yc-oss
python -m app.cli shortlist                  # writes data/shortlist.csv to review
python -m app.cli shortlist --apply          # saves the keep/drop choices
python -m app.cli scrape                     # founders from each YC page
python -m app.cli import-funded              # the funded startups in data/funded_startups.csv
python -m app.cli enrich                     # company About pages (--funded: the funded ones only)
python -m app.cli research                   # launch posts, Hacker News, web search (also takes --funded)
python -m app.cli extract                    # schools, employers and skills, each with its quote
python -m app.cli resolve-emails --verify 40 # published, GitHub, MX, catch-all; verifier for up to 40 founders
python -m app.cli import-found-emails file.csv  # work emails found by hand (SignalHire), each checked first
python -m app.cli rerank                     # rank again for every user, so new founders show up
```

To deploy, `render.yaml` describes the API on Render (health check `/health`; set the backend values in Render's dashboard), and Vercel builds `frontend` as the root folder (set the three `VITE_` values there). Add the live address to Supabase's Site URL and redirect URLs and to the Google OAuth client, and point an UptimeRobot monitor at `/health` every 5 minutes so the free API does not fall asleep.

## Project structure

```
backend/
  app/
    main.py             the API: CORS, routes, /health
    routes/             profile and resume, people, drafts, Tracker (pipeline), dashboard, stats
    pipeline/           the data commands: sync, shortlist, scrape, import, enrich, research, extract, emails, found emails
    fact_extraction.py  reads facts from resumes and founder pages, keeping only quoted ones
    ranking.py          runs rank_people for a user and keeps the reasons
    drafting.py         writes and checks the email paragraph and subject
    sending.py          the demo sender (Brevo), always to the signed-in user
    llm.py              Groq first, free OpenRouter models as backup
    cli.py              python -m app.cli …
  alembic/versions/     tables, rank_people, row-level security, Tracker rules
frontend/
  src/
    pages/              home, sign-in and sign-up, onboarding, dashboard, people, messages, tracker, settings
    components/         app shell, shared UI (dropdown, dialogs, badges), route guards
    hooks/  lib/        data loading with a short cache, drafting, profile, API and types
data/                   shortlist.csv and funded_startups.csv
docs/                   methodology.md, two explainers (matching, catch-all emails), the build plan and the design spec
DECISION.md             every important choice and its trade-off
```

## License

Copyright © 2026 Suryansh Pratap Singh. All rights reserved. The source is public to read; it is not licensed for reuse.
