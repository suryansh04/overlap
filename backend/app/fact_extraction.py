"""Turns free text (a founder bio, a resume) into structured facts we can match on.

Used for founders and for users, so both sides speak the same language:
same school names, same company names, same skill names.
"""

import json
import re
import unicodedata

from sqlalchemy import text

from app.llm import ask_for_json
from app.text_utils import make_slug, spell_out_symbols

FACT_SCHEMA = """Return JSON with exactly these keys:
{
  "educations": [{"institution": str, "degree": str|null, "field": str|null, "start_year": int|null, "end_year": int|null, "evidence": str}],
  "experiences": [{"organization": str, "title": str|null, "start_year": int|null, "end_year": int|null, "evidence": str}],
  "skills": [{"name": str, "evidence": str}]
}"""

# Founders and users must name things the same way, or a shared skill is never found.
NAMING_RULES = """- Use full official names for schools: "Indian Institute of Technology Bombay", not "IITB".
- Use the plain company name: "Amazon", not "Amazon Web Services India Pvt Ltd".
- Write each skill once, by its common full name: "Artificial Intelligence" not "AI", "Machine Learning" not "ML",
  "Natural Language Processing" not "NLP", "JavaScript" not "JS", "PostgreSQL" not "Postgres",
  "Data Structures and Algorithms" not "DSA". Keep product names as they are written: "Node.js", "C++", "GitHub Actions".
- "evidence" is an exact quote copied from the text (at most 25 words) that proves the fact.
- Only use facts that the text states about this person. Never guess.
- If nothing is found for a key, return an empty list."""

FOUNDER_FACTS_PROMPT = f"""You extract facts about one person from the text you are given.
{FACT_SCHEMA}
Rules:
{NAMING_RULES}
- Skills are technical or domain skills (e.g. "Machine Learning", "Python", "Fintech", "Product Management"). At most 8."""

# The broad areas founders are tagged with most often. A resume that clearly shows one should list it,
# because founders are rarely tagged with tools like "React".
COMMON_SKILL_AREAS = (
    "Software Engineering", "Backend Development", "Frontend Development", "Full Stack Development", "Mobile Development",
    "Artificial Intelligence", "Machine Learning", "Deep Learning", "Natural Language Processing", "Computer Vision",
    "Generative AI", "Data Science", "Data Analysis", "Cloud Computing", "DevOps", "Cybersecurity", "Blockchain",
    "Product Management", "Product Development", "UI/UX Design", "Marketing", "Growth Marketing", "Sales",
    "Business Development", "Consulting", "Finance", "Fintech", "Edtech", "SaaS", "Operations Management",
    "Entrepreneurship", "Research",
)

RESUME_RULES = f"""- Read every section from top to bottom. Missing a fact is a mistake.
- educations: every university or college (skip school before university). institution is the college's own name:
  "St. Stephen's College", not "St. Stephen's College, Delhi University". degree short as written ("B.Tech"),
  field of study ("Computer Science").
- experiences: every job, internship, research role and freelance role. Not personal projects, hackathons or clubs.
  organization is the company name only; title is the role. Years as numbers; end_year is null if it is current.
- skills: list ALL of them, with no limit:
  * every programming language, framework, library, database, cloud service, API and tool named anywhere:
    the skills section, the lines under each job, and the project lines;
  * methods and practices the person used ("A/B Testing", "Forecasting", "SEO", "CI/CD", "System Design");
  * the industry of each job when it is clear ("Fintech" for a payments or lending company);
  * the broad areas of the person's jobs, projects and degree, using these names when they fit:
    {", ".join(COMMON_SKILL_AREAS)}. A "Backend Engineer" job is "Software Engineering" and "Backend Development";
    a "Data Science" degree is "Data Science". Not areas that are only mentioned in passing.
  Split grouped items into one skill each: "GitHub Actions (CI/CD)" is "GitHub Actions" and "CI/CD";
  "AWS (EC2, S3)" is "AWS", "EC2" and "S3".
  A skill is what a person would write on the skills line of a resume. Not the features, tasks or results of their
  work ("checkout", "KYC flow", "dashboards", "order events", "cost reduction"), and not soft skills ("teamwork").
{NAMING_RULES}"""

RESUME_FACTS_PROMPT = f"""You read one resume and list every fact we can use to match its writer with startup founders.
{FACT_SCHEMA}
Rules:
{RESUME_RULES}"""

# Adds many new names in one query. Companies we learn from people are employers, not startups.
ENTITY_INSERT_SQL = {
    "organization": "insert into organizations (name, slug, kind) select name, slug, 'employer' from new_names on conflict (slug) do nothing",
    "institution": "insert into institutions (name, slug) select name, slug from new_names on conflict (slug) do nothing",
    "skill": "insert into skills (name, slug) select name, slug from new_names on conflict (slug) do nothing",
}
ENTITY_TABLES = {"organization": "organizations", "institution": "institutions", "skill": "skills"}
# Short names people often type for Indian schools. The three named IIITs come first,
# because their full names differ from the other IIITs.
SHORT_SCHOOL_NAMES = {
    "IIIT Hyderabad": "International Institute of Information Technology Hyderabad",
    "IIIT Bangalore": "International Institute of Information Technology Bangalore",
    "IIIT Delhi": "Indraprastha Institute of Information Technology Delhi",
    "IIIT": "Indian Institute of Information Technology",
    "IIT": "Indian Institute of Technology",
    "IIM": "Indian Institute of Management",
    "NIT": "National Institute of Technology",
}


# Short or other names for the same skill, so "AI" on a resume and "Artificial Intelligence" on a founder match.
# The AI is asked to write full names already; this catches the times it does not.
SKILL_FULL_NAMES = {
    "ai": "Artificial Intelligence",
    "ml": "Machine Learning",
    "nlp": "Natural Language Processing",
    "genai": "Generative AI",
    "llm": "Large Language Models",
    "llms": "Large Language Models",
    "js": "JavaScript",
    "ts": "TypeScript",
    "postgres": "PostgreSQL",
    "k8s": "Kubernetes",
    "dsa": "Data Structures and Algorithms",
    "oop": "Object-Oriented Programming",
    "oops": "Object-Oriented Programming",
    "dbms": "Database Management Systems",
}
EARLIEST_YEAR, LATEST_YEAR = 1950, 2100


def normalise_for_matching(value: str) -> str:
    """'• Built the React + TS UI…' -> 'built the react ts ui'. PDFs add bullets, odd spaces and symbols
    that the AI often drops when it quotes, so we compare letters and numbers only."""
    folded = spell_out_symbols(unicodedata.normalize("NFKC", value))
    return " ".join(re.findall(r"[a-z0-9]+", folded))


def is_quoted_in(evidence: str, source_text: str) -> bool:
    """The AI must quote the text. If the quote isn't really there, we drop the fact."""
    quote = normalise_for_matching(evidence or "")
    return bool(quote) and quote in normalise_for_matching(source_text)


def is_named_in(name: str, source_text: str) -> bool:
    """True when the name itself is written in the text, as whole words. Names of one or two letters ("Go", "R")
    are too easy to find by chance ("go-to-market"), so those need a real quote instead."""
    normalised_name = normalise_for_matching(name)
    return len(normalised_name) > 2 and f" {normalised_name} " in f" {normalise_for_matching(source_text)} "


def is_backed_by_text(key: str, name: str, evidence: str | None, source_text: str) -> bool:
    """Schools and jobs need a real quote or their name in the text. A skill must be named in the text,
    because any real line can be quoted; only the broad areas we list may be read from a quote ("Fintech" from a
    payments job). Short names like "Go" or "R" must appear, with the same capitals, in their quote."""
    has_real_quote = is_quoted_in(evidence, source_text)
    if key != "skills":
        return has_real_quote or is_named_in(name, source_text)
    names_short_skill_in_quote = has_real_quote and re.search(rf"(?<!\w){re.escape(name)}(?!\w)", evidence)
    is_listed_area = full_skill_name(name) in COMMON_SKILL_AREAS
    return is_named_in(name, source_text) or bool(names_short_skill_in_quote) or (has_real_quote and is_listed_area)


def line_naming(name: str, source_text: str) -> str:
    """The first line of the text that names this fact, or the name itself if it is split across lines."""
    return next((line.strip() for line in source_text.splitlines() if is_named_in(name, line)), name)


def clean_year(value) -> int | None:
    """The AI sometimes answers "2023" or "Present"; we keep only real years."""
    try:
        year = int(str(value).strip()[:4])
    except (TypeError, ValueError):
        return None
    return year if EARLIEST_YEAR <= year <= LATEST_YEAR else None


def full_skill_name(name: str) -> str:
    return SKILL_FULL_NAMES.get(name.strip().lower(), name.strip())


# The field that names each kind of fact. A fact without a name is useless, so we drop it.
FACT_NAME_FIELDS = {"educations": "institution", "experiences": "organization", "skills": "name"}


def same_fact_key(key: str, fact: dict) -> tuple:
    """Two facts with this same key are one fact said twice."""
    name = make_slug(fact[FACT_NAME_FIELDS[key]])
    if key == "experiences":
        return name, make_slug(fact.get("title") or "")
    if key == "educations":
        return name, make_slug(fact.get("degree") or "")
    return (make_slug(full_skill_name(fact["name"])),)


def keep_proven_facts(answer: dict, source_text: str) -> dict:
    """Keeps facts that have a name and are backed by the text: their quote is in it, or their name is.
    Also tidies years and drops repeats."""
    proven_facts = {}
    for key, name_field in FACT_NAME_FIELDS.items():
        seen_keys = set()
        proven_facts[key] = []
        for fact in answer.get(key) or []:
            if not isinstance(fact, dict) or not str(fact.get(name_field) or "").strip():
                continue
            # Checked by the name as written ("Postgres"), and only then renamed ("PostgreSQL").
            name_as_written = str(fact[name_field]).strip()
            # A "skill" of many words is a sentence the AI copied, not a skill.
            if key == "skills" and len(name_as_written.split()) > MAX_LISTED_SKILL_WORDS:
                continue
            if not is_backed_by_text(key, name_as_written, fact.get("evidence"), source_text):
                continue
            # Without a real quote, the line that names the fact is the best proof we can show.
            if not is_quoted_in(fact.get("evidence"), source_text):
                fact["evidence"] = line_naming(name_as_written, source_text)
            fact[name_field] = full_skill_name(name_as_written) if key == "skills" else name_as_written
            for year_field in ("start_year", "end_year"):
                if year_field in fact:
                    fact[year_field] = clean_year(fact[year_field])
            fact_key = same_fact_key(key, fact)
            if fact_key not in seen_keys:
                seen_keys.add(fact_key)
                proven_facts[key].append(fact)
    return proven_facts


def extract_facts(person_description: str, source_text: str) -> dict:
    """Asks the AI for a founder's schools, jobs and skills, and returns only the ones the text backs up."""
    answer = ask_for_json(FOUNDER_FACTS_PROMPT, f"Person: {person_description}\n\nText:\n{source_text}")
    return keep_proven_facts(answer, source_text)


# Resume headings we know. A short line in capitals is also taken as a heading.
RESUME_HEADINGS = {
    "education", "experience", "work experience", "professional experience", "employment", "work", "projects",
    "personal projects", "skills", "technical skills", "key skills", "core skills", "tools", "technologies",
    "tech stack", "achievements", "awards", "certifications", "publications", "summary", "profile", "about",
    "interests", "hobbies", "languages", "extracurricular", "extracurricular activities", "leadership",
    "positions of responsibility", "volunteering", "coursework", "relevant coursework", "other",
}
# Headings whose lines are lists of skills. "Languages" alone is left out: it is often English, Hindi…
SKILL_HEADING_WORDS = ("skill", "tool", "technolog", "tech stack", "coursework")
MAX_LISTED_SKILL_WORDS = 5
MAX_LISTED_SKILL_CHARS = 40


def is_resume_heading(line: str) -> bool:
    words = line.strip().rstrip(":").strip()
    if not words or len(words) > MAX_LISTED_SKILL_CHARS or "," in words:
        return False
    return words.lower() in RESUME_HEADINGS or (words.isupper() and any(letter.isalpha() for letter in words))


def skills_from_skills_section(resume_text: str) -> list[dict]:
    """Reads the skills section with plain code, so no listed skill is ever skipped.
    'Data & Infra: PostgreSQL, AWS (EC2, S3)' -> PostgreSQL, AWS, EC2, S3, each with its line as proof."""
    listed_skills = []
    is_in_skills_section = False
    for line in resume_text.splitlines():
        if is_resume_heading(line):
            is_in_skills_section = any(word in line.lower() for word in SKILL_HEADING_WORDS)
            continue
        if not is_in_skills_section:
            continue
        # "Languages: Python, Java" -> "Python, Java". Brackets and bullets separate items too.
        items_text = line.split(":", 1)[1] if ":" in line else line
        for item in re.split(r"[,;|•·()\[\]]", items_text):
            item = item.strip(" .-–*").removeprefix("and ").strip()
            is_short_name = 0 < len(item) <= MAX_LISTED_SKILL_CHARS and len(item.split()) <= MAX_LISTED_SKILL_WORDS
            if is_short_name and not item.isdigit():
                # "atomic updates" -> "Atomic updates", but "gRPC" and "scikit-learn" stay as written.
                name = item[0].upper() + item[1:] if item.islower() and " " in item else item
                listed_skills.append({"name": name, "evidence": line.strip()})
    return listed_skills


# Job titles and fields of study name broad areas plainly, and founders are tagged with these areas.
AREAS_IN_TITLES = {
    r"software (engineer|develop)": "Software Engineering",
    r"back[\s-]?end": "Backend Development",
    r"front[\s-]?end": "Frontend Development",
    r"full[\s-]?stack": "Full Stack Development",
    r"data scien": "Data Science",
    r"machine learning|\bml\b": "Machine Learning",
    r"product manag": "Product Management",
    r"data analy": "Data Analysis",
    r"devops": "DevOps",
    r"marketing": "Marketing",
}


def skill_areas_from_titles(reading: dict) -> list[dict]:
    """'Software Engineering Intern (Backend)' -> Software Engineering and Backend Development, quoting the title."""
    areas = []
    for key, fields in (("experiences", ("title",)), ("educations", ("degree", "field"))):
        for fact in reading.get(key) or []:
            if not isinstance(fact, dict):
                continue
            for field in fields:
                title = str(fact.get(field) or "")
                areas += [
                    {"name": area, "evidence": title}
                    for pattern, area in AREAS_IN_TITLES.items()
                    if re.search(pattern, title, flags=re.IGNORECASE)
                ]
    return areas


def extract_resume_facts(resume_text: str) -> dict:
    """The AI reads the whole resume; the skills section is also read by code, so a listed skill is never skipped."""
    # It is one resume per user, so we let the AI think harder than for the founder batch.
    # If every free AI is busy, we still keep what code can read; the user adds the rest on the next screen.
    try:
        ai_reading = ask_for_json(RESUME_FACTS_PROMPT, f"Resume:\n{resume_text}")
    except RuntimeError:
        ai_reading = {}
    ai_reading["skills"] = (
        (ai_reading.get("skills") or []) + skills_from_skills_section(resume_text) + skill_areas_from_titles(ai_reading)
    )
    return keep_proven_facts(ai_reading, resume_text)


def expand_short_school_names(name: str) -> str:
    # 'IIT Delhi' -> 'Indian Institute of Technology Delhi', the name the founder data uses.
    for short_name, full_name in SHORT_SCHOOL_NAMES.items():
        name = re.sub(rf"^{short_name}\b", full_name, name.strip(), flags=re.IGNORECASE)
    return name


def name_as_stored(entity_type: str, name: str) -> str:
    if entity_type == "institution":
        return expand_short_school_names(name)
    if entity_type == "skill":
        return full_skill_name(name)
    return name.strip()


def find_or_create_entities(db, entity_type: str, names: list[str]) -> dict[str, int]:
    """Ids for many schools, companies or skills at once, creating the new ones. Each database trip is slow,
    so this takes three queries however many names there are."""
    slug_by_name = {name: make_slug(name_as_stored(entity_type, name)) for name in names}
    params = {"type": entity_type, "slugs": list(set(slug_by_name.values()))}
    id_by_slug = dict(db.execute(text("""
        select alias_normalised, entity_id from entity_aliases
        where entity_type = :type and alias_normalised = any(:slugs)"""), params).all())

    new_names = {slug: name_as_stored(entity_type, name) for name, slug in slug_by_name.items() if slug not in id_by_slug}
    if new_names:
        rows = json.dumps([{"name": name, "slug": slug} for slug, name in new_names.items()])
        id_by_slug |= dict(db.execute(text(f"""
            with new_names as (select * from jsonb_to_recordset(cast(:rows as jsonb)) as r(name text, slug text)),
            inserted as ({ENTITY_INSERT_SQL[entity_type]} returning id, slug),
            known as (select id, slug from inserted
                      union select id, slug from {ENTITY_TABLES[entity_type]} where slug in (select slug from new_names)),
            aliases as (
                insert into entity_aliases (entity_type, entity_id, alias, alias_normalised)
                select :type, known.id, new_names.name, known.slug from known join new_names using (slug)
                on conflict do nothing)
            select slug, id from known"""), {"type": entity_type, "rows": rows}).all())
    return {name: id_by_slug[slug] for name, slug in slug_by_name.items()}


def find_or_create_entity(db, entity_type: str, name: str) -> int:
    return find_or_create_entities(db, entity_type, [name])[name]
