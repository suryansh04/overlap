<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.png">
  <img alt="Overlap: cold emails to startup founders, built on real common ground" src=".github/assets/banner-light.png" width="100%">
</picture>

<br>

![React 19](https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react&logoColor=61dafb)
![FastAPI](https://img.shields.io/badge/FastAPI-009485?style=flat-square&logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-1c1c1c?style=flat-square&logo=supabase&logoColor=3ecf8e)
![Groq](https://img.shields.io/badge/Groq-open--weight_models-f55036?style=flat-square)

**[Try it live](https://overlap-outreach.vercel.app/)** · **[Watch the demo](https://www.loom.com/share/737bea45a2e0453188616744e6a25611)** · **[How it works](#how-it-works)** · **[Run locally](#run-locally)** · **[Decisions](DECISION.md)**

</div>

<br>

Overlap helps job seekers write cold emails to founders of Indian startups. Upload your resume, and Overlap ranks 144 founders by what you really share with them, such as a school, an employer or a skill. Every shared fact shows the founder's own words and a link to its source. Overlap then writes a short email from those facts only, and you edit it, send it and track the conversation.

Sending is a demo: every email goes to **your own inbox**, never to a founder.

<p align="center">
  <img src=".github/assets/hero.jpg" alt="The Overlap homepage" width="100%">
</p>

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <img src=".github/assets/people.png" alt="A founder's profile with shared facts and their sources">
      <h3>Founders ranked by what you share</h3>
      Each match comes with its reason, the founder's own words and a source link.
    </td>
    <td width="50%" valign="top">
      <img src=".github/assets/messages.png" alt="A draft email next to the facts it uses">
      <h3>Emails built only from facts</h3>
      The AI writes one paragraph; your intro, ask and sign-off stay your own. Each address is marked Verified or Unconfirmed.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src=".github/assets/tracker.png" alt="The Tracker board">
      <h3>A Tracker for every conversation</h3>
      Contacted, Replied, Meeting set, Completed, with next steps and notes.
    </td>
    <td width="50%" valign="top">
      <img src=".github/assets/what-we-read.png" alt="The facts read from a resume, each with its quote">
      <h3>A resume you can check</h3>
      Every school, job and skill read from your resume shows its line, and you can fix any of them.
    </td>
  </tr>
</table>

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/architecture-dark.png">
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/architecture-light.png">
  <img alt="The React app on Vercel uses Supabase Auth and calls FastAPI on Render, which uses Supabase Postgres, Groq and Brevo. A data pipeline fills the database." src=".github/assets/architecture-light.png" width="100%">
</picture>

1. **Collect.** 164 active Indian YC startups from [yc-oss](https://github.com/yc-oss/api), cut to 69 by rules and a review by hand, plus 12 recently funded startups from funding news. LinkedIn is not scraped.
2. **Extract.** An open-weight AI model lists each founder's schools, employers and skills. Code keeps a fact only if its quote is really in the source page.
3. **Find emails.** Published addresses first, then public GitHub commits, then common patterns checked with a verifier, and SignalHire by hand for the few left. Unproven addresses are labelled Unconfirmed.
4. **Rank.** One SQL function gives points for each shared fact, and shows each point as a reason.
5. **Write.** The AI writes one paragraph from up to two shared facts, and code rejects invented names, filler and long emails.

| Founder data | |
| --- | --- |
| Startups | 77 (66 YC, 11 recently funded) |
| Founders | 144, all with an email; 128 with quoted facts |
| Emails | 63 verified, 81 unconfirmed |

Every important choice and its trade-off is in [DECISION.md](DECISION.md).

## Run locally

**You need:** Node.js 20.19+, Python 3.11+, a [Supabase](https://supabase.com) project, and API keys for [Groq](https://console.groq.com) and [Brevo](https://www.brevo.com). The data commands also need [Firecrawl](https://www.firecrawl.dev) and [MyEmailVerifier](https://myemailverifier.com).

**1. Supabase.** Turn on Email sign-in (and Google, if you want it), add `http://localhost:5173/**` to the redirect URLs, and turn off "Confirm email".

**2. Backend.** Each `.env.example` explains its values; fill in `.env` before the next command.

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e .
cp .env.example .env             # then fill in .env
alembic upgrade head             # creates the tables, the ranking function and the access rules
uvicorn app.main:app --port 8000
```

**3. Frontend**, in a second terminal:

```bash
cd frontend
npm install
cp .env.example .env             # then fill in .env
npm run dev                      # open http://localhost:5173
```

**4. Founder data.** A new database has no founders. From `backend/`, with the virtual environment on, `python -m app.cli --help` lists the data commands in the order they run, from `sync` to `rerank`.

## Project structure

```
backend/
  app/
    main.py               starts the API: CORS, routes, /health
    routes/               the API: profile and resume, people, drafts, tracker, dashboard, stats
    pipeline/             the data commands: sync, shortlist, scrape, import, enrich, research, extract, emails
    fact_extraction.py    reads schools, jobs and skills from resumes and founder pages; keeps only quoted facts
    ranking.py            runs the rank_people SQL function and saves each reason
    drafting.py           has the AI write the email paragraph, then checks it
    sending.py            the demo sender (Brevo), always to the signed-in user
    llm.py                Groq first, a free OpenRouter model as backup
    cli.py                python -m app.cli
  alembic/versions/       SQL migrations: tables, rank_people, row-level security, Tracker rules
frontend/
  src/
    pages/                one file per screen: home, sign-in, onboarding, dashboard, people, messages, tracker, settings
    components/           the app frame (sidebar, top bar), shared UI, and the sign-in and setup guards
    hooks/                loading data with a saved copy, the profile, drafting, screen-size checks
    lib/                  the API and Supabase clients, the sign-in session, types, formatting
  public/                 images and the favicon
data/
  shortlist.csv           every active Indian YC startup, with why it passed or failed the rules
  funded_startups.csv     the hand-picked recently funded startups
render.yaml               how Render runs the API
DECISION.md               the main decisions and their trade-offs
```

## License

Copyright © 2026 Suryansh Pratap Singh. All rights reserved. The source is public to read; it is not licensed for reuse.
