# Proofr cold-email tool: design spec

Date: 2026-12-06. Deadline: Monday 7 December 2026, 6 PM IST (form: https://tally.so/r/KplXXz).

## 1. Goal

Build a cold-emailing tool in the spirit of mpped.com, for **YC startups in India**. A user signs up, adds their background, sees founders ranked by what they share, reads each founder's profile, reviews a personal email per founder, sends it (test send to self only) and tracks outreach.

Success means:
- The whole flow runs end to end on real data (hosted link).
- A real, sourced database of Indian YC startups and founders, with a working founder-email approach on a real sample.
- Every claim in a draft email can be traced to a source.
- Frugal: free tiers only; no keys in the repo.
- Strong UI in the spirit of Mapped (brownie points).

## 2. Decisions taken

| # | Decision |
|---|---|
| D1 | Startups: Indian YC companies only. Shortlist = rules + user's manual keep/drop (option C). |
| D2 | Shortlist rules: status Active; region India; team size 5 to 500; batch year 2020 or later; tech-heavy (AI, dev tools, B2B SaaS) by industry/tags/one-liner keywords. Current result: 69 companies, 25 hiring. |
| D3 | Users: multi-user with Supabase Auth (plan B). |
| D4 | Sending (DECISION D-13; Gmail part cut in D-14, so everyone uses the demo sender): "Continue with Google" signs in and asks for Gmail send permission, so Google users send from their own Gmail. Email + password users get the demo sender. Either way the recipient is forced to the signed-in user's own email. |
| D5 | Screens: Landing, Onboarding, People (table + dossier), Messages, Pipeline, Dashboard. **No Meetings calendar**; a meeting date field on the pipeline card instead. |
| D6 | Hosting: Vercel (frontend), Render free (FastAPI, one service), Supabase (Postgres + Auth), UptimeRobot pings `/health` every 5 minutes. |
| D7 | LLM: open-source Llama model on Groq free tier; OpenRouter (free models) as fallback. Keys only in env vars. |
| D8 | Crawling: YC company pages fetched with plain httpx (robots.txt allows `/companies/<slug>`; founders are in the page's `data-page` JSON). Firecrawl free tier (1,000 credits/month) only for thin profiles (company About/Team pages). No LinkedIn scraping; LinkedIn URL is stored as a link only. |
| D9 | Email verification: MyEmailVerifier free tier (100 checks/day). Real sample of 30 to 40 founders verified; free steps for all. |
| D10 | pgvector similarity is out of scope; listed under "Beyond the product". |

## 3. Stack

- **Frontend:** React + TypeScript + Vite + Tailwind + Watermelon UI (shadcn registry). Fonts: Instrument Serif (Times-like display) + Inter. React Router, TanStack Query, Supabase JS (auth only).
- **Backend:** FastAPI (Python 3.11), SQLAlchemy 2 + Alembic (raw SQL in migrations for RLS, triggers, functions, views), httpx, pypdf for resume text.
- **Database:** Supabase Postgres with `pg_trgm`.
- **Data scripts:** Python CLI in the backend package, run by the owner, not by users.

## 4. Architecture

```
React app (Vercel) --Supabase JS--> Supabase Auth (JWT)
      | Bearer JWT
      v
FastAPI (Render) -- verifies JWT (Supabase JWKS / secret)
   /health  /profile  /people  /people/{id}  /drafts  /send  /pipeline  /dashboard  /gmail-token
      |
      +-- Supabase Postgres (RLS on user tables)
      +-- Groq (Llama) / OpenRouter fallback
      +-- SMTP demo sender / Gmail API (Google sign-in users)

Offline CLI (owner):
  sync (yc-oss) -> shortlist (rules + keep/drop CSV) -> scrape (YC pages) -> enrich (Firecrawl, thin only)
  -> extract (LLM: educations, experiences, skills with evidence) -> resolve emails (MX, catch-all probe, patterns, verifier)
```

The API connects to Postgres as a role that respects RLS for user tables by setting `request.jwt.claims` per transaction (or filters by `user_id` in every query and RLS acts as the second guard).

## 5. Data model

**Lookup tables:** `organizations` (name, slug, domain, kind), `institutions` (name, slug, city), `skills` (name, slug, category), `entity_aliases` (alias text → entity type + id; trigram index).

**Shared data (read-only to users):**
- `sources` (url, kind `yc_page|company_site|firecrawl|yc_oss`, fetched_at, content_hash)
- `startups` (org_id, yc_slug, one_liner, description, website, batch, team_size, industry, tags[], is_hiring, location, logo_url, `search_tsv` generated + GIN, `selection` enum `rule_in|user_added|user_dropped`, selection_reason)
- `people` (startup_id, full_name, title, bio, linkedin_url, twitter_url, avatar_url, city)
- `educations` (person_id, institution_id, degree, field, start_year, end_year, source_id, evidence)
- `experiences` (person_id, org_id, title, start_date, end_date, source_id, evidence)
- `person_skills` (person_id, skill_id, source_id, evidence)
- `email_candidates` (person_id, address, pattern, priority; unique person_id+address)
- `email_checks` (candidate_id, verdict enum `valid|invalid|catch_all|unknown|published`, provider, raw_status, checked_at)
- `domain_checks` (domain, has_mx, is_catch_all, checked_at)
- view `person_best_email` (address + confidence `verified|catch_all_guess|none`)

**User data (RLS: `user_id = auth.uid()`):**
- `profiles` (user_id PK, full_name, city, grew_up, target_roles[], interests[], resume_path, resume_text, email_template_intro, email_template_ask, signature)
- `user_educations`, `user_experiences`, `user_skills` (same shape as the founder tables, `source` = `resume|answer`, evidence)
- `match_runs` (user_id, weights jsonb, created_at)
- `matches` (run_id, user_id, person_id, score, rank, reasons jsonb)
- `threads` (user_id, person_id, stage enum `drafted|contacted|replied|meeting_set|completed`, next_step, due_date, meeting_at, notes; unique user_id+person_id)
- `messages` (thread_id, kind `initial|follow_up`, subject, body, fact_ids int[], status `draft|sent`, sent_via `demo|gmail`, sent_to, sent_at)
- `thread_events` (thread_id, user_id, type `drafted|sent|stage_changed|note`, from_stage, to_stage, created_at)
- `gmail_accounts` (user_id, email, encrypted_refresh_token)

**Database logic:**
- Enums and check constraints for stages and verdicts.
- Trigger on `thread_events` insert: applies `to_stage` to `threads.stage`, rejects illegal moves (allowed forward: drafted→contacted→replied→meeting_set→completed; contacted→completed allowed; no moves backwards except by an explicit `reopen` event).
- SQL function `rank_people(p_user uuid, p_weights jsonb)` returns (person_id, score, reasons) using joins on ids.
- Indexes: GIN on `search_tsv`; trigram on `entity_aliases.alias`; (user_id, stage) on `threads`; (run_id, rank) on `matches`.

## 6. Data pipeline (CLI)

1. **sync:** fetch `https://yc-oss.github.io/api/companies/all.json`; upsert India companies into `organizations` + `startups`.
2. **shortlist:** apply rules (D2) → write `data/shortlist.csv` with `keep` column; owner edits; `shortlist --apply` sets `selection` and reason.
3. **scrape:** for each kept startup, GET its YC page (1 request per 2 s, descriptive User-Agent), parse `data-page` JSON → `people`, `sources`.
4. **enrich:** for founders whose bio is empty or has no school/employer, Firecrawl the company site About/Team page (max 2 credits per company); store as `sources`.
5. **extract:** LLM reads bio + enrichment text → JSON `{educations[], experiences[], skills[]}`, each with an `evidence` quote. Code keeps an item only if its evidence string occurs in the source text. Names are normalised through `entity_aliases` (exact, then trigram ≥ 0.6, else new entity).
6. **resolve-emails:** per section 8.

Every step is idempotent and safe to re-run.

## 7. Matching and email writing

**Ranking** (`rank_people`): hard filter = kept startups, exclude people with a `threads` row in `contacted` or later from "suggested today". Points: same school 30 (+10 same degree or overlapping years); same past employer 25 each; shared skill 5 each (max 20); user interest matches startup industry/tags 15; same city 10; hiring 10; founder role fits target role 5; verified email 3. Score = min(100, total). Max 2 founders per startup in daily suggestions. If no shared school/employer, reason "No shared school or employer; ranked by fit". Weights saved in `match_runs`.

**Resume parsing:** pypdf text → LLM → JSON facts with evidence (same evidence check as step 5); shown in the "What we read" side panel for the user to fix; plus onboarding answers (city grown up in, target roles, interests).

**Draft writing:**
1. Select facts: top 1 to 2 shared facts + 1 startup fact (one-liner/description), each with id and source.
2. LLM writes one paragraph + subject; returns JSON `{subject, paragraph, fact_ids_used}`. Intro, ask and signature are the user's fixed template text.
3. Validator: every proper noun (school, org, person) in the paragraph must be in the allowed set; ≥ 1 shared fact used when one exists; whole email ≤ 120 words; banned filler list; fact_ids_used ⊆ given ids.
4. One retry with the failure reasons; then fall back to a template paragraph built from the facts.
5. UI shows each fact's evidence and source link beside the draft.

## 8. Founder emails

Per founder, stop at the first good result:
0. Published email on YC launch post / company site that names the founder → `published`.
1. Domain from the startup website; none → `none` (manual).
2. MX lookup (dnspython); no MX → `none`.
3. Catch-all probe once per domain with a random local part via the verifier; catch-all → all founders there `catch_all_guess` (first pattern), no further checks.
4. Candidates: `first`, `first.last`, `flast`, `firstlast`, `first_last`, `firstl`, `last` (ported from yc-auto-apply `candidates.py`).
5. Verify in order with MyEmailVerifier, stop at first `valid`; quota exhaustion pauses the run, never fails it.
6. Persist every check; `person_best_email` picks the answer.

Sample: free steps for all kept founders; verifier on the top 30 to 40 founders. The doc reports real counts (verified / catch-all / not found / checks per founder).

Cost per 1,000 founders (about 3,000 checks): free tier $0 (about 30 days); paid MyEmailVerifier about $12 to $24; NeverBounce about $24; Hunter Starter about $49 for a month. Prices to be confirmed on vendor pages before the doc quotes them.

## 9. Sending

- **Demo sender (email + password users):** SMTP (Gmail app password of a project account) or Resend free tier. `sent_to` is always the signed-in user's auth email; subject prefixed `[Demo → founder@domain]`; body footer states the real intended recipient. Server-side enforced; the client cannot override.
- **Gmail (Google sign-in users):** Supabase Google sign-in asks for the `gmail.send` scope with offline access. Right after sign-in the frontend posts the provider refresh token to `/gmail-token`; the server stores it encrypted (Fernet key in env). Sends from the user's Gmail to the user's own address only, with the same subject prefix and footer as the demo sender (`ALLOW_REAL_SEND=false`). The Google OAuth app is "In production" but not verified, so users see Google's unverified-app screen; limit 100 users.
- Sending moves the thread to `contacted` and logs `sent`.

## 10. Screens

- **Landing:** dithered pixel-art sky hero (generated image), serif headline with one italic word, Inter body, "Get started" CTA; sections: how it works (3 steps), the data (69 startups, how sourced), footer. Shows "waking server" state if `/health` is slow.
- **Auth:** Supabase "Continue with Google" (also grants Gmail send) or email + password, on split-screen sign in / sign up pages.
- **Onboarding (stepper):** upload resume → "What we read" panel (editable facts) → questions (city grown up in, target roles, interests) → done.
- **Dashboard:** ready-to-send drafts, emails sent count, activity heatmap (from `thread_events`), shortcuts (edit template, improve profile).
- **People:** table (rank, person, role, startup, batch, location, university, connection) with filters and search; checkboxes + "Draft emails"; "N suggested today → Start". Dossier view: list left, profile right (shared facts on top, experience and education timelines, startup card, email confidence badge, LinkedIn link).
- **Messages:** Drafts / Outbox tabs; editor with subject, body, regenerate, evidence panel beside; Save, Send, Send-and-next.
- **Pipeline:** kanban Contacted / Replied / Meeting set / Completed with drag or menu to move; card shows next step + due date + meeting date; search and filters.
- **Settings:** email template, which sender is in use (Gmail or demo), sign out.

Look: Bionis-like clean light app shell, Mapped-like blue accent, Instrument Serif headings + Inter, light and dark themes.

## 11. Security and safety

- No keys in the repo; `.env.example` only; keys in Render/Vercel env.
- JWT checked on every API route; RLS on every user table.
- Real founder emails are never sent (D4 safeguards).
- Polite crawling: robots.txt respected, 2 s spacing, cached sources.
- Resume files in a private Supabase Storage bucket per user.

## 12. Testing

- No test files (project rule). Each plan step ends with a manual check by the user in the running product or in Supabase.
- Claude runs type checks, builds and the app itself before handing a step over.
- Final manual end-to-end run on the hosted app before submission.

## 13. Deliverables

1. Hosted app link (Vercel) + GitHub repo with README (setup steps, env vars, scripts).
2. Methodology Google Doc with the 9 required headings, in order.
3. Form note: number of startups, sourcing, email finding and checking.
4. Explainers already made: matching and email writing; catch-all.

## 14. Out of scope (for "Beyond the product")

pgvector similarity matching; Meetings calendar; automatic reply detection for demo mode; scheduled sends; follow-up sequences beyond one manual follow-up; non-YC startups; team/agency accounts.
