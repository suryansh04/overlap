"""Turns free text (a founder bio, a resume) into structured facts we can match on.

Used for founders and for users, so both sides speak the same language:
same school names, same company names, same skill names.
"""

import re

from sqlalchemy import text

from app.llm import ask_for_json
from app.text_utils import make_slug

FACT_EXTRACTION_PROMPT = """You extract facts about one person from the text you are given.
Return JSON with exactly these keys:
{
  "educations": [{"institution": str, "degree": str|null, "field": str|null, "start_year": int|null, "end_year": int|null, "evidence": str}],
  "experiences": [{"organization": str, "title": str|null, "start_year": int|null, "end_year": int|null, "evidence": str}],
  "skills": [{"name": str, "evidence": str}]
}
Rules:
- Only use facts that the text states about this person. Never guess.
- "evidence" is an exact quote copied from the text (at most 25 words) that proves the fact.
- Use full official names: "Indian Institute of Technology Bombay", not "IITB"; "Amazon", not "Amazon Web Services India Pvt Ltd".
- Skills are technical or domain skills (e.g. "Machine Learning", "Python", "Fintech", "Product Management"). At most 8.
- If nothing is found for a key, return an empty list."""

ENTITY_INSERT_SQL = {
    "organization": "insert into organizations (name, slug, kind) values (:name, :slug, 'employer') on conflict (slug) do nothing",
    "institution": "insert into institutions (name, slug) values (:name, :slug) on conflict (slug) do nothing",
    "skill": "insert into skills (name, slug) values (:name, :slug) on conflict (slug) do nothing",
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


def squash_whitespace(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip().lower()


def is_quoted_in(evidence: str, source_text: str) -> bool:
    """The AI must quote the text. If the quote isn't really there, we drop the fact."""
    return bool(evidence) and squash_whitespace(evidence) in squash_whitespace(source_text)


# The field that names each kind of fact. A fact without a name is useless, so we drop it.
FACT_NAME_FIELDS = {"educations": "institution", "experiences": "organization", "skills": "name"}


def extract_facts(person_description: str, source_text: str) -> dict:
    """Returns only the facts that have a name and whose evidence quote really appears in source_text."""
    answer = ask_for_json(FACT_EXTRACTION_PROMPT, f"Person: {person_description}\n\nText:\n{source_text}")
    return {
        key: [
            fact for fact in answer.get(key) or []
            if isinstance(fact, dict)
            and (fact.get(name_field) or "").strip()
            and is_quoted_in(fact.get("evidence") or "", source_text)
        ]
        for key, name_field in FACT_NAME_FIELDS.items()
    }


def expand_short_school_names(name: str) -> str:
    """'IIT Delhi' -> 'Indian Institute of Technology Delhi', the name the founder data uses."""
    for short_name, full_name in SHORT_SCHOOL_NAMES.items():
        name = re.sub(rf"^{short_name}\b", full_name, name.strip(), flags=re.IGNORECASE)
    return name


def find_or_create_entity(db, entity_type: str, name: str) -> int:
    """Returns the id of a school, company or skill, creating it the first time we see it."""
    if entity_type == "institution":
        name = expand_short_school_names(name)
    normalised = make_slug(name)
    entity_id = db.execute(
        text("select entity_id from entity_aliases where entity_type = :type and alias_normalised = :normalised"),
        {"type": entity_type, "normalised": normalised},
    ).scalar()
    if entity_id:
        return entity_id

    table = ENTITY_TABLES[entity_type]
    db.execute(text(ENTITY_INSERT_SQL[entity_type]), {"name": name.strip(), "slug": normalised})
    entity_id = db.execute(text(f"select id from {table} where slug = :slug"), {"slug": normalised}).scalar()
    db.execute(
        text("""
        insert into entity_aliases (entity_type, entity_id, alias, alias_normalised)
        values (:type, :entity_id, :alias, :normalised) on conflict do nothing
        """),
        {"type": entity_type, "entity_id": entity_id, "alias": name.strip(), "normalised": normalised},
    )
    return entity_id
