# Overlap: methodology

Overlap helps a job seeker write to founders of Indian startups: YC startups, and a hand-picked set that raised money recently. It ranks founders by what the user genuinely shares with them, shows the evidence, writes a short email from facts it can prove, and tracks each conversation. Demo sending only: every email goes to the user's own inbox.

## Approach

The brief rewards credible data and judgment, so I built around one rule: **every claim the product makes must point to a source.**

- A fact about a founder (a school, an employer, a skill) is kept only if the AI quotes the page it came from and code finds that quote in the page.
- A fact about the user comes from their resume, and the user checks and edits it before anything uses it.
- Ranking is a sum of points for shared facts, and each point is shown as a reason ("Both studied at IIT Bombay").
- The AI writes only one paragraph of each email, from those facts. Code rejects any name that is not in the facts, filler phrases, and anything about the sender. After three failed tries, a plain template built only from the facts is used.
- The intro, the ask and the sign-off are the user's own words (Settings).

The flow is: sign in (Google or email) → upload resume → check "What we read" → People (ranked table and dossier) → draft emails → Messages (edit, rewrite, send to self) → Tracker (contacted → replied → meeting set → completed) → Dashboard.

## Data sourcing

| Step | Source | Result |
|---|---|---|
| Startups | Public yc-oss dataset (YC's directory as JSON) | 165 active YC startups in India |
| Shortlist | Rules: active, India, 5 to 500 people, batch 2020 or later, tech-heavy (AI, dev tools, B2B SaaS by industry, tags and one-liner); then a manual keep/drop review with a reason per company | 69 startups, 25 hiring (66 still have founders in the app) |
| Funded startups | A research sheet of recently funded Indian startups, cut to the 12 most credible: a named round, a news report (TechCrunch, Inc42, YourStory) or the company's own announcement, an India base and named founders. Every link was opened before import. | 12 startups, 16 founders (11 and 15 after removing founders with no work email) |
| Founders | Each company's YC page (allowed by YC's robots.txt; founders are in the page's JSON) | 135 YC founders, plus Nimit Mehra (step 6 below); 129 kept after removing those with no work email, 115 of them with a bio |
| Extra pages | YC launch posts (28), Hacker News (4), web search results about the founder (320), company About pages for thin profiles (11, Firecrawl) | 441 sources in all (with the YC pages and funding news), each stored with its text |
| Facts | Open-weight model extracts schools, employers and skills with a quote; code keeps only quotes found in the page | 128 of 144 founders with facts: 98 educations, 158 jobs, 494 skills |

I did not scrape LinkedIn (its terms forbid it); the LinkedIn URL from YC is stored as a link only. Names are normalised so both sides speak the same language: "IIT Bombay" becomes "Indian Institute of Technology Bombay", "AI" becomes "Artificial Intelligence", and C++, C# and C stay three different skills.

## Email-finding method

For each founder, stop at the first good answer:

1. **Published:** an address at the company's domain printed on a page about them that clearly belongs to them (not hello@ or team@). 11 found.
2. **GitHub commits:** a founder's public commits carry the email they commit with; one at the company's domain is theirs. Free, and it found 6, including two where the pattern guess was wrong.
3. **Domain check:** does the domain receive email at all (MX record)? 76 of the 77 domains do. Websites that are an app-store or social page are not used as a domain, and one startup that moved domain was updated.
4. **Catch-all check:** one made-up address per domain goes to the verifier. If the server accepts it, it accepts everything, so checks prove nothing there. 46 of those 76 domains are catch-all; their founders get the most common pattern as an "unconfirmed" address and no more checks are spent.
5. **Pattern guesses**, most common first (first@, first.last@, flast@, …, plus both parts of two-word first names such as "Sri Teja"), checked with MyEmailVerifier until the first "valid". The free plan allows 100 checks a day, so I verified a sample, richest profiles first.
6. **SignalHire, by hand, for the founders still left:** I looked up the 13 founders with no address. Only work addresses were loaded, each checked with the verifier first (4 valid; 2 could not be proven and are shown as unconfirmed). Personal Gmail or Yahoo addresses were left out, because the app shows every founder's address to its users. SignalHire also showed a third Zeo Route Planner co-founder, Nimit Mehra (listed on YC's page), who was added.
7. **Removed:** the 8 founders still without a work email (6 had only a personal address, 2 had none; RecordBook has no website and SpadeWorks' domain is gone) were deleted, so every founder in the app can be emailed.

| Result | Founders |
|---|---|
| Verified: 11 published, 6 GitHub, 42 pattern guesses proved by the verifier, 4 SignalHire | 63 |
| Unconfirmed (catch-all domain, or found but not provable) | 81 |
| None (these 8 founders were removed, so every founder shown can be emailed) | 0 |

142 verifier checks were used on pattern guesses: 42 valid, 87 invalid, 13 unknown (an "unknown" is checked again on the next run). 44 of the invalid ones were for the 8 removed founders. The app shows the confidence next to every address, so the user knows which emails are proven. I did not check addresses over SMTP myself: most networks block port 25, and it looks like abuse to mail servers.

## Matching and personalisation

**Reading the user.** The resume PDF is read in two ways. An AI reads the whole resume for schools, jobs and skills (each with a quote). Code also reads the skills section line by line, and turns job titles into broad areas ("Software Engineering Intern (Backend)" gives Software Engineering and Backend Development). A skill counts only if it is written in the resume, so nothing is invented. On four test resumes with known answers (a real one, a two-column layout, an abbreviation-heavy one and a non-technical one), this found 95 to 97 percent of the expected facts. The first version found 3 of 46 skills on the real resume; the fix and its test loop are in the git history. The user then removes or adds facts on the "What we read" screen, with suggestions that use the same names as the founder data.

**Ranking.** One SQL function scores every founder: shared school 30 points (plus 10 for the same degree or overlapping years), shared employer 25, shared skills 5 each up to 20, an interest that matches the startup's tags or industry 15, the same city 10, hiring 10, a role fit 5 (from the founder's title or past job titles, since most YC founders are titled just "Founder"), and 3 hidden points for a verified email. Words are compared as whole words, so "AI" does not match "Retail". Each run keeps its weights, so any ranking can be explained later.

**Writing.** For each founder, the email uses the top two shared facts plus the startup's one-liner, each with its quote and source, shown beside the draft. The AI writes only the middle paragraph and the subject. Code checks: no capitalised names outside the facts (with "IIT" allowed for "Indian Institute of Technology"), at least one shared fact used, no filler ("excited", "synergy", "aligns with"), nothing about the sender's background (the intro, filled from the user's own latest job, does that), and at most 120 words. On eight test founders, seven drafts passed on the first or second try; the rest used the template.

## Tools and AI used

- **Language model:** `openai/gpt-oss-120b` on Groq's free tier (open weights). Two other Groq models and a free OpenRouter model (`:free` only, enforced at startup) are backups. When a person is waiting, a busy model is skipped at once instead of waited for; if all fail, resume reading still saves what code can read, and drafting falls back to the template.
- **Firecrawl** (free plan): web search about founders and company About pages.
- **MyEmailVerifier** (free plan, 100 checks a day).
- **Hacker News Algolia API** and **yc-oss** (free, no key).
- **Brevo** (free plan, 300 emails a day): sends the demo emails. Render's free servers block email over SMTP, so the API is used over HTTPS.
- **Claude Code** helped me build the app; every design choice and trade-off is recorded in DECISION.md in the repo.

## Tech stack and architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, motion, React Router. Pages load on demand; the last answer for each page is kept so going back is instant.
- **Backend:** FastAPI (Python), SQLAlchemy 2, Alembic migrations in plain SQL.
- **Database and auth:** Supabase Postgres and Supabase Auth. Row-level security protects every user table. A trigger only lets a conversation move forward (moving back needs an explicit "reopen"). Ranking is one SQL function.
- **Hosting:** Vercel (frontend), Render free tier (API), UptimeRobot pinging `/health` so the free server stays awake.
- **Data scripts:** a CLI in the backend (`sync`, `shortlist`, `scrape`, `import-funded`, `enrich`, `research`, `extract`, `resolve-emails`, `import-found-emails`, `rerank`), run by me, not by users.
- **Safety:** the server picks the recipient of every email (the signed-in user), so nothing the browser sends can reach a founder. Sending is claimed in the database first, so a double click sends once.

## Costs

Everything in this build ran on free tiers: **$0**.

Estimated cost per 1,000 founders at paid rates (prices from public pricing pages and trackers, December 2026; they change often):

| Item | Usage per 1,000 founders | Estimated cost |
|---|---|---|
| YC pages, yc-oss, Hacker News, DNS (MX) | about 500 page fetches | $0 |
| Firecrawl (search 2 credits per 10 results; About pages for thin profiles) | about 2,300 credits | about $9 to $12 |
| Language model (fact extraction, about 4,000 tokens per founder) | about 3M input and 1M output tokens | about $1 to $2 |
| Email verification (one catch-all probe per domain, then a few guesses where it is not catch-all) | about 1,700 checks | about $1.50 to $4.50 |
| **Total** | | **about $12 to $19 per 1,000 founders** |

Free-tier limits set the speed instead of the price: 100 verifier checks a day means about 17 days for 1,000 founders, and the language model's per-minute limit means extraction runs in batches.

## Limitations and trade-offs

- **Mostly YC.** Clean, public and legal data. 12 recently funded startups from news were added by hand (11 remain after the removals); a regular feed of funding news is the next step.
- **Thin profiles.** 29 of 144 founders have no bio (funding news gives none for its 15 founders), and 16 have no facts at all; they still rank on interests, city and hiring.
- **Unconfirmed emails.** 81 founders have an address no check can prove (mostly catch-all domains). The app labels them clearly instead of pretending.
- **Points, not meaning.** Ranking counts shared facts; it does not see that "payments" and "fintech" are related.
- **Demo sending.** Emails come from a shared demo address (through Brevo) and go only to the user. Sending from the user's own Gmail was designed (Google sign-in with send permission) but cut for time (DECISION D-14).
- **Free-tier speed.** The free AI and verifier limits slow down large runs; the API stays responsive by skipping busy models and falling back to code.
- **No meetings calendar.** A meeting date and time on the Tracker card instead.

## Beyond the product

- **Send from the user's own Gmail** (the D-13 design): store the Google refresh token encrypted, send through the Gmail API, still forced to the user's own address in demo mode.
- **Meaning-based matching:** embeddings (pgvector) so related words match, combined with the current explainable points.
- **Replies in the app:** read replies through Gmail and move Tracker cards automatically.
- **Follow-ups:** suggest a short follow-up after a week without a reply, built from the same facts.
- **More sources:** other accelerators and Indian startup databases, with the same quote-checked extraction.
- **Learning from outcomes:** adjust ranking weights from which matches actually reply.
