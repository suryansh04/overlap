import re

from app.db import fetch_all, fetch_one
from app.fact_extraction import SHORT_SCHOOL_NAMES
from app.llm import ask_for_json

MAX_EMAIL_WORDS = 120
MAX_DRAFT_ATTEMPTS = 3
MAX_SHARED_FACTS = 2
BANNED_SUBJECT_WORDS = ["connection", "connecting", "learning", "opportunit", "quick question", ":", "?", " and "]
# Word starts, so "leverag" also catches "leveraging" and "synerg" catches "synergies".
BANNED_PHRASES = [
    "hope this email finds you", "came across your profile", "passion", "synerg", "leverag", "game-chang",
    "game chang", "revolution", "excited", "thrilled", "reach out", "touch base", "solid foundation",
    "align with", "aligns with", "studied together", "worked together", "resonat",
    # Claims about the sender or asks, which belong to the user's own intro and ask.
    "firsthand", "where i ", "my own", "my perspective", "my insight", "my experience", "my background",
    "i'd love", "i’d love", "could support", "could complement", "could contribute",
    "our time", "we tackled", "reminds me",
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
- Say nothing about the sender's background, jobs, skills or experience: the email's intro already does that.
- Write names exactly as they appear in the facts. Do not shorten them.
- Mention at least one shared fact if any are given, in a natural way. A shared school or employer means
  both went there, maybe years apart: write "we both studied at", never "together".
- 2 or 3 sentences, at most 60 words. Plain, warm, specific. No flattery.
- Do not greet, do not introduce the sender, do not ask for anything: other parts of the email do that.
- The subject is 3 to 7 words, in sentence case (only the first word and names start with a capital).
  It reads like a note from a peer: the strongest shared fact plus one specific detail of what the startup
  builds. Use a school's short form in the subject when one is given. Say "alum" only for a shared school
  or employer. Good subjects, each shaped differently:
    "IIT Delhi alum on Spark Studio's voice tutors"
    "Fellow BCG alum, about Hiration's resume builder"
    "From one IIT Bombay grad to Lab0"
    "Event tech at Zuddl, from a fellow SaaS fan"
    "Your take on AI for construction sites" (when nothing is shared)
  Never in a subject: "and" joining two topics, a colon, a question mark, an emoji, or the words
  connection, connecting, learning, opportunity, quick question.
- fact_ids_used lists the ids of the facts you used.
- Never use a word that starts with any of these: """ + ", ".join(BANNED_PHRASES) + "."

SHARED_FACT_SENTENCES = {
    "school": "You both studied at {label}.",
    "employer": "You both worked at {label}.",
    "skill": "You both have {label} in your background.",
    "interest": "The sender is interested in {label}, which {startup} works on.",
}


def founder_evidence(db, person_id: int, kind: str, label: str) -> dict:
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


def latest_role(db, user_id: str) -> str | None:
    job = fetch_one(db, """
        select title, organizations.name from user_experiences join organizations on organizations.id = organization_id
        where user_id = :user_id and title is not null
        order by end_year desc nulls first, start_year desc nulls last limit 1""", {"user_id": user_id})
    if not job:
        return None
    article = "an" if job["title"][:1].lower() in "aeiou" else "a"
    return f"{article} {job['title']} at {job['name']}"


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


def looks_like_a_brand(word: str) -> bool:
    return bool(re.search(r"[A-Z0-9]", word[1:]))


# Capitalised words not in the facts are probably invented names. The first word of a sentence
# is capitalised anyway ("Exploring…"), so it counts only when it looks like a brand.
def capitalised_words_outside(texts: list[str], allowed_text: str) -> set[str]:
    allowed_words = {word.lower() for word in re.findall(r"[A-Za-z0-9]+", allowed_text)} | COMMON_CAPITALISED_WORDS
    unknown_words = set()
    for sentence in (part for text in texts for part in re.split(r"(?<=[.!?])\s+", text)):
        first_word = re.match(r"\W*(\w+)", sentence)
        for word in re.findall(r"\b[A-Z][A-Za-z0-9]*\b", sentence):
            is_sentence_start = first_word is not None and first_word.group(1) == word
            if word.lower() not in allowed_words and (not is_sentence_start or looks_like_a_brand(word)):
                unknown_words.add(word)
    return unknown_words


def short_school_name(school_name: str) -> str:
    for short_name, full_name in SHORT_SCHOOL_NAMES.items():
        if school_name.lower().startswith(full_name.lower()):
            rest = school_name[len(full_name):].lstrip(" ,")
            return f"{short_name} {rest}".strip()
    return school_name


def in_sentence_case(subject: str, allowed_text: str) -> str:
    allowed_words = {word.lower() for word in re.findall(r"[A-Za-z0-9]+", allowed_text)}
    words = subject.split(" ")
    words[0] = words[0][:1].upper() + words[0][1:]
    return " ".join(words[:1] + [
        # Only the letters are compared, so "Zuddl's" or "Lab0," still counts as the name "Zuddl" or "Lab0".
        word[:1].lower() + word[1:]
        if word[:1].isupper() and re.match(r"[A-Za-z0-9]*", word).group().lower() not in allowed_words
        and not looks_like_a_brand(word)
        else word
        for word in words[1:]
    ])


def problems_with_paragraph(answer: dict, facts: list[dict], allowed_text: str, fixed_word_count: int) -> list[str]:
    paragraph, subject = answer.get("paragraph") or "", answer.get("subject") or ""
    used_ids = answer.get("fact_ids_used") or []
    problems = []
    if not paragraph or not subject:
        problems.append("The subject or the paragraph is empty.")
    unknown_names = capitalised_words_outside([subject, paragraph], allowed_text)
    if unknown_names:
        problems.append(f"These words are not in the facts, remove them: {', '.join(sorted(unknown_names))}.")
    shared_ids = {fact["id"] for fact in facts if fact["kind"] in SHARED_FACT_SENTENCES}
    if shared_ids and not shared_ids & set(used_ids):
        problems.append("Use at least one shared fact.")
    if not set(used_ids) <= {fact["id"] for fact in facts}:
        problems.append("fact_ids_used has ids that were not given.")
    filler = [phrase for phrase in BANNED_PHRASES if phrase in f"{subject} {paragraph}".lower()]
    weak_subject = [word.strip() for word in BANNED_SUBJECT_WORDS if word in subject.lower()]
    if weak_subject:
        problems.append(f"The subject must not contain: {', '.join(weak_subject)}. Follow the good subject examples.")
    if filler:
        problems.append(f"Remove filler words: {', '.join(filler)}.")
    if fixed_word_count + len(paragraph.split()) > MAX_EMAIL_WORDS:
        problems.append(f"Too long: the whole email must be at most {MAX_EMAIL_WORDS} words.")
    return problems


# 'Zoko - Sell more on WhatsApp.' -> 'sell more on WhatsApp'. A Title Case line stays as written,
# or only its first word would lose its capital.
def readable_one_liner(person: dict) -> str:
    one_liner = re.sub(rf"^{re.escape(person['startup_name'])}\s*[-:–]\s*", "", person["one_liner"].strip())
    one_liner = one_liner.rstrip(".").strip()
    words = one_liner.split()
    is_sentence = len(words) > 1 and words[1][:1].islower()
    first_word_is_plain = words[:1] and words[0][1:].islower()
    return one_liner[:1].lower() + one_liner[1:] if is_sentence and first_word_is_plain else one_liner


# The fallback is built only from the facts, so it can't say anything untrue.
def template_paragraph(facts: list[dict], person: dict) -> dict:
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
    subject = (f"{short_school_name(shared[0]['label'])} alum, curious about {person['startup_name']}"
               if shared and shared[0]["kind"] == "school" else f"Curious about what {person['startup_name']} is building")
    return {"subject": subject, "paragraph": " ".join(sentences), "fact_ids_used": [fact["id"] for fact in facts]}


# Greeting, intro, ask and signature. The user sets these in Settings; plain defaults fill the gaps.
# The AI never writes about the sender, so it can't invent a job or a skill they don't have.
def email_parts(profile: dict, person: dict, sender_role: str | None) -> tuple[str, str, str, str]:
    sender_name = profile["full_name"] or "me"
    greeting = f"Hi {person['full_name'].split()[0]},"
    role_words = f", {sender_role}," if sender_role else ","
    intro = profile["email_intro"] or f"I'm {sender_name}{role_words} and I'm looking for my next role at an early-stage startup."
    ask = profile["email_ask"] or "Would you be open to a 15-minute chat in the next week or two?"
    signature = profile["signature"] or sender_name
    return greeting, intro, ask, signature


def write_draft(db, user_id: str, person_id: int) -> dict:
    person = fetch_one(db, """
        select people.id, people.full_name, people.title, organizations.name as startup_name,
               startups.one_liner, startups.yc_url
        from people join startups on startups.id = people.startup_id
        join organizations on organizations.id = startups.organization_id where people.id = :person_id""",
        {"person_id": person_id})
    profile = fetch_one(db, "select full_name, email_intro, email_ask, signature from profiles where user_id = :user_id",
                        {"user_id": user_id})
    facts = pick_facts(db, user_id, person)
    greeting, intro, ask, signature = email_parts(profile, person, latest_role(db, user_id))

    allowed_text = " ".join([fact["text"] for fact in facts] + [person["full_name"], person["startup_name"], profile["full_name"] or ""])
    # "IIT Bombay" is how people write "Indian Institute of Technology Bombay", so the short form is allowed too.
    allowed_text += " " + " ".join(
        short_name for short_name, full_name in SHORT_SCHOOL_NAMES.items() if full_name.lower() in allowed_text.lower()
    )
    fixed_word_count = len(" ".join([greeting, intro, ask, signature]).split())
    request = (f"Founder: {person['full_name']}, {person['title'] or 'founder'} at {person['startup_name']}\n"
               "Facts:\n" + "\n".join(f"- {fact['id']}: {fact['text']}" for fact in facts))
    school_short_forms = [f"{fact['label']} = {short_school_name(fact['label'])}" for fact in facts
                          if fact.get("kind") == "school" and short_school_name(fact["label"]) != fact["label"]]
    if school_short_forms:
        request += "\nShort forms for the subject: " + "; ".join(school_short_forms)

    answer = None
    for _ in range(MAX_DRAFT_ATTEMPTS):
        try:
            answer_from_ai = ask_for_json(PARAGRAPH_PROMPT, request, wait_when_busy=False)
        except RuntimeError:
            break
        # The checks below read text and a list of ids, so other shapes from the AI are made into those first.
        used_ids = answer_from_ai.get("fact_ids_used")
        candidate = {
            "subject": in_sentence_case(str(answer_from_ai.get("subject") or ""), allowed_text),
            "paragraph": str(answer_from_ai.get("paragraph") or ""),
            "fact_ids_used": [str(fact_id) for fact_id in used_ids] if isinstance(used_ids, list) else [],
        }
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


def all_drafts(db, user_id: str, status: str | None = None, message_id: int | None = None) -> list[dict]:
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
        where messages.user_id = :user_id
          and (cast(:status as text) is null or messages.status = cast(:status as message_status))
          and (cast(:message_id as bigint) is null or messages.id = :message_id)
        order by messages.updated_at desc""", {"user_id": user_id, "status": status, "message_id": message_id})
