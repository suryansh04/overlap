"""Writes one personal email per founder, and makes sure it only says true things.

1. Pick facts: the top 1 or 2 things the user shares with the founder, plus one fact about the startup.
   Each fact keeps its quote and source, so the user can check it.
2. The AI writes only the middle paragraph and the subject, from those facts.
3. Code checks the paragraph: no names that are not in the facts, no filler, short enough.
4. If the check fails, the AI gets one more try with the reasons. Then we use a plain template.
The intro, the ask and the signature are the user's own fixed text.
"""

import re

from app.db import fetch_all, fetch_one
from app.llm import ask_for_json

MAX_EMAIL_WORDS = 120
MAX_SHARED_FACTS = 2
BANNED_PHRASES = [
    "hope this email finds you well", "came across your profile", "passionate", "synergy", "leverage",
    "game-changer", "game changer", "revolutionary", "excited to connect", "reach out", "touch base",
]
# Capitalised words that are fine anywhere, because they are not names of schools, companies or people.
COMMON_CAPITALISED_WORDS = {
    "i", "we", "you", "your", "our", "my", "the", "this", "that", "it", "its", "as", "after", "since", "when",
    "given", "having", "both", "like", "also", "and", "but", "so", "what", "how", "while", "at", "in", "on",
    "with", "seeing", "being", "really", "a", "an", "if", "yc", "fellow", "hi", "hello", "thanks", "congrats",
}

PARAGRAPH_PROMPT = """You write the middle paragraph of a short cold email from a job seeker to a startup founder.
Return JSON: {"subject": str, "paragraph": str, "fact_ids_used": [str]}
Rules:
- Use only the facts given. Never add a school, company, person, product or number that is not in them.
- Say nothing about the sender's background, skills or work except the "sender" facts. If there are none, say nothing about it.
- Write names exactly as they appear in the facts. Do not shorten them.
- Mention at least one shared fact if any are given, in a natural way.
- 2 or 3 sentences, at most 60 words. Plain, warm, specific. No flattery.
- Do not greet, do not introduce the sender, do not ask for anything: other parts of the email do that.
- The subject is at most 8 words, in sentence case (only the first word and names start with a capital).
- fact_ids_used lists the ids of the facts you used."""

SHARED_FACT_SENTENCES = {
    "school": "You both studied at {label}.",
    "employer": "You both worked at {label}.",
    "skill": "You both work with {label}.",
    "interest": "The sender is interested in {label}, which {startup} works on.",
}
MAX_SENDER_SKILLS = 3


def founder_evidence(db, person_id: int, kind: str, label: str) -> dict:
    """The quote and page that prove the founder's side of a shared fact."""
    sql = {
        "school": """select evidence, sources.url from educations join institutions on institutions.id = institution_id
                     left join sources on sources.id = source_id where person_id = :person_id and institutions.name = :label""",
        "employer": """select evidence, sources.url from experiences join organizations on organizations.id = organization_id
                       left join sources on sources.id = source_id where person_id = :person_id and organizations.name = :label""",
        "skill": """select evidence, sources.url from person_skills join skills on skills.id = skill_id
                    left join sources on sources.id = source_id where person_id = :person_id and skills.name = :label""",
    }.get(kind)
    row = fetch_one(db, sql + " limit 1", {"person_id": person_id, "label": label}) if sql else None
    return {"evidence": row["evidence"], "source_url": row["url"]} if row else {"evidence": None, "source_url": None}


def sender_facts(db, user_id: str, facts_so_far: int) -> list[dict]:
    """What the email may say about the sender: their latest job and top skills, from their own profile."""
    latest_job = fetch_one(db, """
        select coalesce(title || ' at ', 'Worked at ') || organizations.name as text
        from user_experiences join organizations on organizations.id = organization_id
        where user_id = :user_id order by end_year desc nulls first, start_year desc nulls last limit 1""",
        {"user_id": user_id})
    skills = fetch_all(db, """
        select skills.name from user_skills join skills on skills.id = skill_id
        where user_id = :user_id order by skills.name limit :limit""", {"user_id": user_id, "limit": MAX_SENDER_SKILLS})
    texts = ([f"The sender's latest role: {latest_job['text']}."] if latest_job else []) + (
        [f"The sender's skills: {', '.join(skill['name'] for skill in skills)}."] if skills else [])
    return [
        {"id": f"f{facts_so_far + index}", "kind": "sender", "label": "You", "text": fact_text,
         "evidence": None, "source_url": None}
        for index, fact_text in enumerate(texts, start=1)
    ]


def pick_facts(db, user_id: str, person: dict) -> list[dict]:
    reasons = fetch_one(db, """
        select reasons from matches
        where person_id = :person_id and run_id = (select max(id) from match_runs where user_id = :user_id)""",
        {"person_id": person["id"], "user_id": user_id})
    shared_reasons = [reason for reason in (reasons or {}).get("reasons") or [] if reason["kind"] in SHARED_FACT_SENTENCES]

    facts = []
    for reason in shared_reasons[:MAX_SHARED_FACTS]:
        facts.append({
            "id": f"f{len(facts) + 1}",
            "kind": reason["kind"],
            "label": reason["label"],
            "text": SHARED_FACT_SENTENCES[reason["kind"]].format(label=reason["label"], startup=person["startup_name"]),
            **founder_evidence(db, person["id"], reason["kind"], reason["label"]),
        })
    facts += sender_facts(db, user_id, len(facts))
    if person["one_liner"]:
        facts.append({
            "id": f"f{len(facts) + 1}",
            "kind": "startup",
            "label": person["startup_name"],
            "text": f"{person['startup_name']}: {person['one_liner']}",
            "evidence": person["one_liner"],
            "source_url": person["yc_url"],
        })
    return facts


def capitalised_words_outside(text: str, allowed_text: str) -> set[str]:
    """Words that look like names (start with a capital) but do not appear in the facts we gave."""
    allowed_words = {word.lower() for word in re.findall(r"[A-Za-z0-9]+", allowed_text)} | COMMON_CAPITALISED_WORDS
    return {word for word in re.findall(r"\b[A-Z][A-Za-z0-9]*\b", text) if word.lower() not in allowed_words}


def problems_with_paragraph(answer: dict, facts: list[dict], allowed_text: str, fixed_word_count: int) -> list[str]:
    paragraph, subject = answer.get("paragraph") or "", answer.get("subject") or ""
    used_ids = answer.get("fact_ids_used") or []
    problems = []
    if not paragraph or not subject:
        problems.append("The subject or the paragraph is empty.")
    unknown_names = capitalised_words_outside(f"{subject} {paragraph}", allowed_text)
    if unknown_names:
        problems.append(f"These words are not in the facts, remove them: {', '.join(sorted(unknown_names))}.")
    shared_ids = {fact["id"] for fact in facts if fact["kind"] in SHARED_FACT_SENTENCES}
    if shared_ids and not shared_ids & set(used_ids):
        problems.append("Use at least one shared fact.")
    if not set(used_ids) <= {fact["id"] for fact in facts}:
        problems.append("fact_ids_used has ids that were not given.")
    if any(phrase in paragraph.lower() for phrase in BANNED_PHRASES):
        problems.append("Remove filler phrases like 'passionate' or 'reach out'.")
    if fixed_word_count + len(paragraph.split()) > MAX_EMAIL_WORDS:
        problems.append(f"Too long: the whole email must be at most {MAX_EMAIL_WORDS} words.")
    return problems


def readable_one_liner(person: dict) -> str:
    """'Zoko - Sell more on WhatsApp.' -> 'sell more on WhatsApp'"""
    one_liner = re.sub(rf"^{re.escape(person['startup_name'])}\s*[-:–]\s*", "", person["one_liner"].strip())
    one_liner = one_liner.rstrip(".").strip()
    return one_liner[:1].lower() + one_liner[1:] if one_liner[:2].istitle() and not one_liner[:2].isupper() else one_liner


def template_paragraph(facts: list[dict], person: dict) -> dict:
    """The safe fallback: built only from the facts, so it can't say anything untrue."""
    shared = [fact for fact in facts if fact["kind"] in ("school", "employer")]
    opener = {
        "school": "I saw that we both studied at {label}.",
        "employer": "I saw that we both worked at {label}.",
    }
    sentences = [opener[fact["kind"]].format(label=fact["label"]) for fact in shared[:1]]
    if person["one_liner"] and not person["one_liner"].rstrip().endswith("…"):
        sentences.append(f"I have been following what {person['startup_name']} is building: {readable_one_liner(person)}.")
    else:
        # A cut-off line ("...tasks just…") reads badly, so we leave it out.
        sentences.append(f"I have been following what {person['startup_name']} is building.")
    subject = f"Fellow {shared[0]['label']} alum" if shared and shared[0]["kind"] == "school" else f"Quick question about {person['startup_name']}"
    return {"subject": subject, "paragraph": " ".join(sentences), "fact_ids_used": [fact["id"] for fact in facts]}


def email_parts(profile: dict, person: dict) -> tuple[str, str, str, str]:
    """Greeting, intro, ask and signature. The user sets these in Settings. We fill gaps with plain defaults."""
    sender_name = profile["full_name"] or "me"
    greeting = f"Hi {person['full_name'].split()[0]},"
    intro = profile["email_intro"] or f"I'm {sender_name}, and I'm looking for my next role at an early-stage startup."
    ask = profile["email_ask"] or "Would you be open to a 15-minute chat in the next week or two?"
    signature = profile["signature"] or sender_name
    return greeting, intro, ask, signature


def write_draft(db, user_id: str, person_id: int) -> dict:
    """Returns {subject, body, facts_used} for one founder."""
    person = fetch_one(db, """
        select people.id, people.full_name, people.title, organizations.name as startup_name,
               startups.one_liner, startups.yc_url
        from people join startups on startups.id = people.startup_id
        join organizations on organizations.id = startups.organization_id where people.id = :person_id""",
        {"person_id": person_id})
    profile = fetch_one(db, "select full_name, email_intro, email_ask, signature from profiles where user_id = :user_id",
                        {"user_id": user_id})
    facts = pick_facts(db, user_id, person)
    greeting, intro, ask, signature = email_parts(profile, person)

    allowed_text = " ".join([fact["text"] for fact in facts] + [person["full_name"], person["startup_name"], profile["full_name"] or ""])
    fixed_word_count = len(" ".join([greeting, intro, ask, signature]).split())
    request = (f"Founder: {person['full_name']}, {person['title'] or 'founder'} at {person['startup_name']}\n"
               "Facts:\n" + "\n".join(f"- {fact['id']}: {fact['text']}" for fact in facts))

    answer = None
    for _ in range(2):
        try:
            candidate = ask_for_json(PARAGRAPH_PROMPT, request)
        except RuntimeError:
            break
        problems = problems_with_paragraph(candidate, facts, allowed_text, fixed_word_count)
        if not problems:
            answer = candidate
            break
        request += "\n\nYour last answer had these problems. Fix them:\n" + "\n".join(f"- {problem}" for problem in problems)
    if answer is None:
        answer = template_paragraph(facts, person)

    body = "\n\n".join([greeting, intro, answer["paragraph"].strip(), ask, signature])
    # We keep every fact the AI was given (it often uses one without listing it), so the user can check them all.
    return {"subject": answer["subject"].strip(), "body": body, "facts_used": facts}


def all_drafts(db, user_id: str, status: str | None = None) -> list[dict]:
    return fetch_all(db, """
        select messages.id, messages.thread_id, messages.subject, messages.body, messages.facts_used,
               messages.status, messages.sent_to, messages.sent_at, messages.updated_at,
               people.id as person_id, people.full_name, people.title, people.avatar_url,
               organizations.name as startup_name, person_best_email.address as founder_email,
               person_best_email.confidence as email_confidence, threads.stage
        from messages
        join threads on threads.id = messages.thread_id
        join people on people.id = threads.person_id
        join startups on startups.id = people.startup_id
        join organizations on organizations.id = startups.organization_id
        left join person_best_email on person_best_email.person_id = people.id
        where messages.user_id = :user_id and (cast(:status as text) is null or messages.status = cast(:status as message_status))
        order by messages.updated_at desc""", {"user_id": user_id, "status": status})
