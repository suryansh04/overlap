# Decisions

This file records the important decisions for this project. Each decision has one question, the options, the choice and the reason. Use simple words (ASD-STE100 style): short sentences, one idea per sentence, active voice.

Add a decision only if it changes what we build, what it costs, or what we tell Proofr. Do not add small code choices.

## Format

Copy this block for a new decision. Put the newest decision at the bottom. Do not delete an old decision. If you change it, set its status to "Replaced by D-xx" and add a new decision.

```md
## D-xx: <Question, as a short question>

- **Date:** YYYY-MM-DD
- **Status:** Accepted | Replaced by D-xx
- **Doc section:** <Methodology doc heading that uses this>

**Options**
1. <Option A>: <one line>
2. <Option B>: <one line>

**Choice:** <Option>.

**Why:** <1 to 3 short sentences.>

**Cost of this choice:** <What we lose or risk, 1 sentence.>
```

---

## D-01: Which startups go in our database?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Data sourcing

**Options**
1. All Indian startups from many sources.
2. Only YC startups in India.

**Choice:** Only YC startups in India.

**Why:** I want to work at YC startups. YC data is public, clean and has founder names, bios and links.

**Cost of this choice:** We miss good Indian startups that are not in YC.

## D-02: How do we choose the startups that I want to work at?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Data sourcing

**Options**
1. Rules only.
2. Hand-picked only.
3. Rules make a shortlist. Then I keep or drop each startup by hand.

**Choice:** Option 3.

**Why:** Rules are clear and repeatable: active, 5 to 500 people, batch 2020 or newer, AI, dev tools or B2B SaaS. My review removes startups that are not tech-heavy. The rules gave 69 startups (25 hiring). In my first review I kept all 69.

**Cost of this choice:** The final list depends on my taste. We record each reason so it is clear.

## D-03: How do we get founder data?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Data sourcing

**Options**
1. Scrape LinkedIn.
2. Use the YC company pages, and Firecrawl for missing data.
3. Use a paid data tool (for example Apollo).

**Choice:** Option 2.

**Why:** YC allows its company pages in robots.txt. Each page has the founders, their bios and links. Firecrawl's free plan fills gaps from company websites. LinkedIn does not allow scraping.

**Cost of this choice:** About 1 in 4 founders has no bio, so some profiles are thin. Firecrawl found a company page that names the founders for only 5 of 26 such startups. Result: 110 of 135 founders have at least one fact.

## D-04: How do we find and check founder emails?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Email-finding method

**Options**
1. Pay a finder tool (for example Hunter).
2. Guess common patterns (first@, first.last@) and check them with a verifier.
3. Check addresses ourselves over SMTP.

**Choice:** Option 2, with MyEmailVerifier (100 free checks a day).

**Why:** It is free or very cheap. We check a fake address first. If the server says yes to a fake address (catch-all), we stop and save checks. Own SMTP checks fail because most networks block port 25.

**Cost of this choice:** Catch-all companies only get a "best guess". The free limit means we verify a sample of 30 to 40 founders.

## D-05: Which AI model writes and reads text?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Tools and AI used

**Options**
1. A paid model (for example Gemini or GPT).
2. An open-weight model on Groq's free plan, with a free OpenRouter model as a backup.
3. A local model with Ollama.

**Choice:** Option 2: `openai/gpt-oss-120b` on Groq (open weights, Apache 2.0). Backup: `google/gemma-4-31b-it:free` on OpenRouter. Groq no longer offers Llama.

**Why:** The brief asks for open-source models or free tools. Groq is fast and free. Ollama cannot run on free hosting. The code accepts only OpenRouter models that end in `:free`.

**Cost of this choice:** Free plans have rate limits. Large runs must wait.

## D-06: Do users sign in?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Tech stack and architecture

**Options**
1. One user, no sign-in.
2. Many users, with Supabase sign-in.
3. Many users, with no password (one space per browser).

**Choice:** Option 2.

**Why:** It works like a real product. Each user has their own profile, drafts and pipeline. The database protects each user's rows (row-level security).

**Cost of this choice:** A reviewer must make an account first.

## D-07: How does the tool send emails?

- **Date:** 2026-12-06
- **Status:** Replaced by D-13
- **Doc section:** Approach

**Options**
1. Each user connects their own Gmail.
2. One app sender, and in demo mode the email goes to the user's own address.
3. Both: option 2 for everyone, option 1 for me only.

**Choice:** Option 3.

**Why:** The brief says: do not email real founders. Demo mode makes that safe for every user. Gmail shows the real product path.

**Cost of this choice:** Google allows Gmail sign-in only for test users that I add by hand.

## D-08: How do we rank founders for a user?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Matching and personalisation

**Options**
1. Points for each shared fact (school, employer, skill, interest, city, hiring, role).
2. AI similarity (vectors).

**Choice:** Option 1, in one SQL function. Vectors (pgvector) are a later idea.

**Why:** Points are simple to explain. Each point becomes a reason that the user sees ("Same school: IIT Bombay").

**Cost of this choice:** It does not find matches that use different words for the same thing.

## D-09: How do we keep each email true?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Matching and personalisation

**Options**
1. The AI writes the full email.
2. The AI writes one paragraph from facts with a source. Code checks it. Fixed text does the rest.

**Choice:** Option 2.

**Why:** The AI can invent facts. Code blocks any name that is not in the given facts. If the check fails twice, we use a plain template.

**Cost of this choice:** Emails are a little less free in style.

## D-10: Which stack and hosting do we use?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Tech stack and architecture

**Options**
1. React + FastAPI + Supabase Postgres, on Vercel and Render (free).
2. Next.js only, on Vercel.

**Choice:** Option 1, with UptimeRobot so Render does not sleep.

**Why:** It is my usual stack, so I can explain every part. Postgres lets us show real SQL (row-level security, triggers, functions). All parts are free.

**Cost of this choice:** Two deploys instead of one.

## D-11: What do we leave out?

- **Date:** 2026-12-06
- **Status:** Accepted
- **Doc section:** Limitations and trade-offs

**Options**
1. Copy every Mapped screen.
2. Build the screens the brief asks for, and leave out the Meetings calendar.

**Choice:** Option 2. A meeting date on the pipeline card is enough.

**Why:** The brief does not ask for meetings. The time goes to data quality and the core flow.

**Cost of this choice:** No calendar view for coffee chats.

## D-12: What do we call the app?

- **Date:** 2026-12-07
- **Status:** Accepted
- **Doc section:** Product overview

**Options**
1. Proofr Outreach: the client's product name.
2. Overlap: our own short name.

**Choice:** Overlap.

**Why:** Proofr is the company's own product name, so we should not put it on our app. "Overlap" says what the app does: it finds where you overlap with a founder.

**Cost of this choice:** None. The app name appears only in the page title, the logo text and the demo email sender name.

## D-13: How do users sign in, and how does Gmail sending work?

- **Date:** 2026-12-07
- **Status:** Gmail part replaced by D-14
- **Doc section:** Approach

**Options**
1. Keep D-07: Gmail only for test users that I add by hand.
2. Google sign-in that also asks for Gmail send permission. Every user sends from their own Gmail, only to their own address. Email and password stay as a backup with the demo sender.
3. Google sign-in only. No email and password, no demo sender.

**Choice:** Option 2.

**Why:** Anyone can try the real Gmail path with one click, and no one has to be added by hand. The server always sends to the user's own address, so no real founder gets an email. Email and password still work for people who do not want to give Gmail permission.

**Cost of this choice:** Google has not checked our app, so every user sees a "Google hasn't verified this app" screen and must click Advanced, then Continue. Google allows at most 100 users for an app it has not checked.

## D-14: Do we build sending through the user's Gmail?

- **Date:** 2026-12-07
- **Status:** Accepted (replaces the Gmail part of D-13)
- **Doc section:** Approach

**Options**
1. Build the Gmail path from D-13: keep each Google user's refresh token (encrypted) and send through the Gmail API.
2. Cut it, as the first item of the build plan's "if time runs short" list. Everyone uses the demo sender, and Google sign-in asks only for name and email.

**Choice:** Option 2.

**Why:** The deadline is today, and the People, Messages, Pipeline, Dashboard and Settings screens matter more to the brief. The demo sender already proves the full flow: the email reaches the user's own inbox, and its subject names who it would go to. Asking for Gmail permission without using it would only add Google's "unverified app" warning.

**Cost of this choice:** Emails come from the shared demo Gmail account, not from the user's own address. The Gmail path stays a clear next step: the token storage and the send call are small additions on the server.

## D-15: How does the live server send demo emails?

- **Date:** 2026-12-07
- **Status:** Accepted
- **Doc section:** Tools and AI used

**Options**
1. Keep Gmail over SMTP and pay for Render's Starter plan ($7 a month), because the free plan blocks SMTP ports.
2. Send through Brevo's email API over HTTPS (free, 300 emails a day), from the same demo address.
3. Leave sending working only on a local machine.

**Choice:** Option 2.

**Why:** It is free, it works on the free server, and reviewers can try Send on the live site. The safety rule does not change: the server still picks the signed-in user as the only recipient.

**Cost of this choice:** One more account and key (Brevo), and the demo address must be confirmed in Brevo before it can send.
