# Decisions

The main decisions behind Overlap. Each one gives the question, the options that were considered, the choice, the reason, and what the choice costs. The methodology doc refers to them by number.

| | Decision | Methodology section |
| --- | --- | --- |
| [D-01](#d-01-which-startups-go-in-the-database) | Which startups go in the database? | Data sourcing |
| [D-02](#d-02-how-are-the-startups-chosen) | How are the startups chosen? | Data sourcing |
| [D-03](#d-03-where-does-founder-data-come-from) | Where does founder data come from? | Data sourcing |
| [D-04](#d-04-how-are-founder-emails-found-and-checked) | How are founder emails found and checked? | Email-finding method |
| [D-05](#d-05-which-ai-model-reads-and-writes-text) | Which AI model reads and writes text? | Tools and AI used |
| [D-06](#d-06-do-users-sign-in) | Do users sign in? | Tech stack and architecture |
| [D-07](#d-07-how-are-founders-ranked-for-a-user) | How are founders ranked for a user? | Matching and personalisation |
| [D-08](#d-08-how-does-each-email-stay-true) | How does each email stay true? | Matching and personalisation |
| [D-09](#d-09-which-stack-and-hosting) | Which stack and hosting? | Tech stack and architecture |
| [D-10](#d-10-whose-address-sends-the-emails) | Whose address sends the emails? | Limitations and trade-offs |
| [D-11](#d-11-how-does-the-live-server-deliver-email) | How does the live server deliver email? | Tools and AI used |

---

## D-01: Which startups go in the database?

**Options**
1. All Indian startups, from many sources.
2. Only YC startups in India.
3. YC startups in India, plus a small set of recently funded Indian startups picked by hand.

**Choice:** Option 3.

**Why:** YC's directory is public, clean and allowed to use, and it names the founders. Recently funded startups are often hiring, so 12 of them were added from funding news, each with a named round, a news report or company announcement, an India base and named founders.

**Cost:** The database misses most Indian startups outside YC.

## D-02: How are the startups chosen?

**Options**
1. Rules only.
2. A hand-picked list only.
3. Rules make a shortlist, then each startup on it is read and kept or dropped by hand.

**Choice:** Option 3.

**Why:** Rules are clear and repeatable: active, 5 to 500 people, a 2020 batch or later, and a tech focus (AI, developer tools or B2B software). The rules record why each startup passed or failed. 69 YC startups passed, 25 of them hiring, and the review by hand kept all 69.

**Cost:** The rules decide almost everything, so a startup they miss is lost. The rule result for each startup is in `data/shortlist.csv`, so it can be checked.

## D-03: Where does founder data come from?

**Options**
1. Scrape LinkedIn.
2. YC company pages, with launch posts, Hacker News, web search and company About pages to fill gaps.
3. A paid data tool, such as Apollo.

**Choice:** Option 2.

**Why:** YC's robots.txt allows its company pages, and each page lists the founders with bios and links. LinkedIn's terms forbid scraping. Every fact keeps a quote from its page, so it can be checked.

**Cost:** Some profiles are thin: 16 of the 144 founders have no facts, and they rank only on interests, city and hiring.

## D-04: How are founder emails found and checked?

**Options**
1. Pay a finder tool, such as Hunter.
2. A free waterfall: published addresses, then public GitHub commits, then common patterns checked with a verifier, then a paid lookup by hand for the few left.
3. Check addresses directly over SMTP.

**Choice:** Option 2, with MyEmailVerifier (100 free checks a day) and SignalHire by hand. Founders with no work email at all are removed, so every founder in the app can be emailed.

**Why:** It costs almost nothing, and the cheapest and most certain sources come first. A made-up address is checked first on each domain: if the server accepts it, the domain accepts every address, so no check can prove anything there and no more checks are spent. Direct SMTP checks fail because most networks block port 25.

**Cost:** On those catch-all domains, the address is the company's most common pattern and is labelled Best guess: 79 of 144 founders. 2 more have a SignalHire address that the verifier could not prove, so 81 in all are Best guess.

## D-05: Which AI model reads and writes text?

**Options**
1. A paid model, such as Gemini or GPT.
2. An open-weight model on Groq's free plan, with free backups.
3. A local model with Ollama.

**Choice:** Option 2: `openai/gpt-oss-120b` on Groq, with two smaller Groq models and a free OpenRouter model as backups.

**Why:** The brief asks for open-source models or free tools. Groq is fast and free, and Ollama cannot run on free hosting. The server refuses to start with an OpenRouter model that does not end in `:free`, so nothing can run up a bill.

**Cost:** Free plans have rate limits, so large data runs must wait.

## D-06: Do users sign in?

**Options**
1. One user, no sign-in.
2. Many users, with Supabase sign-in (Google or email).
3. Many users, with no password (one space per browser).

**Choice:** Option 2.

**Why:** It works like a real product: each user has their own profile, drafts and Tracker, and row-level security in the database protects each user's rows.

**Cost:** A reviewer must make an account first.

## D-07: How are founders ranked for a user?

**Options**
1. Points for each shared fact: school, employer, skills, interest, city, hiring and role fit.
2. AI similarity (vectors).

**Choice:** Option 1, in one SQL function. Vectors (pgvector) are a later step.

**Why:** Points are easy to explain. Each point becomes a reason the user sees, such as "Both studied at IIT Bombay". A skill shared with more than 1 in 5 founders, such as AI, gets no points, because it says little about a real connection.

**Cost:** It misses matches that use different words for the same thing, such as "payments" and "fintech".

## D-08: How does each email stay true?

**Options**
1. The AI writes the whole email.
2. The AI writes one paragraph from facts that have a source, code checks it, and the user's own words do the rest.

**Choice:** Option 2.

**Why:** An AI can invent facts. Code rejects any name that is not in the facts, filler words, a paragraph that uses no shared fact, and emails over 120 words. The AI is also told to say nothing about the sender. After three failed tries, a plain template built from the facts is used.

**Cost:** The emails are a little less free in style.

## D-09: Which stack and hosting?

**Options**
1. React, FastAPI and Supabase Postgres, on Vercel and Render (free plans).
2. Next.js only, on Vercel.

**Choice:** Option 1, with UptimeRobot so the free Render server does not sleep.

**Why:** Python suits the AI, PDF and data work, and Postgres allows real database rules: row-level security, a trigger that guards the Tracker, and ranking as one SQL function. Every part has a free plan.

**Cost:** Two deploys instead of one.

## D-10: Whose address sends the emails?

**Options**
1. Each user sends from their own Gmail (Google sign-in with send permission).
2. One shared demo sender, and every email goes to the signed-in user's own inbox.

**Choice:** Option 2. Option 1 was designed, then cut for time.

**Why:** The brief says not to email real founders, and a demo sender keeps that safe for every user: the server, not the browser, always picks the signed-in user as the recipient. The Gmail path would also show users Google's "unverified app" warning until Google reviews the app.

**Cost:** Emails come from a shared demo address, not the user's own. Sending from Gmail stays the clear next step: store each user's Google token, encrypted, and send through the Gmail API.

## D-11: How does the live server deliver email?

**Options**
1. Gmail over SMTP, on Render's paid Starter plan ($7 a month), because the free plan blocks SMTP.
2. Brevo's email API over HTTPS (free, 300 emails a day).
3. Sending only on a local machine.

**Choice:** Option 2.

**Why:** It is free, it works on the free server, and reviewers can try Send on the live site. The safety rule does not change.

**Cost:** One more account and key, and the demo address must be confirmed in Brevo before it can send.
