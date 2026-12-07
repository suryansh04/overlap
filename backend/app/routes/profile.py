import io
import json

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel, Field
from pypdf import PdfReader
from pypdf.errors import PyPdfError
from sqlalchemy import text

from app.auth import current_user
from app.db import engine, fetch_all, fetch_one, get_db
from app.fact_extraction import expand_short_school_names, extract_resume_facts, find_or_create_entities
from app.ranking import refresh_ranking
from app.text_utils import make_slug

router = APIRouter(prefix="/profile", tags=["profile"])

MAX_RESUME_CHARS = 12000
MAX_RESUME_BYTES = 5 * 1024 * 1024
ADDED_BY_USER = "Added by you"
MAX_ANSWER_CHARS = 200
MAX_TEMPLATE_CHARS = 1500

# The startup data spells cities the current way ("Bengaluru, KA, India"), so old names would never match.
# Startups in "New Delhi" are also in "Delhi", but not the other way round (whole words), so New Delhi is saved as Delhi.
CURRENT_CITY_NAMES = {
    "bangalore": "Bengaluru", "gurgaon": "Gurugram", "bombay": "Mumbai", "madras": "Chennai", "calcutta": "Kolkata",
    "new delhi": "Delhi", "cochin": "Kochi", "mysore": "Mysuru", "trivandrum": "Thiruvananthapuram", "baroda": "Vadodara",
    "allahabad": "Prayagraj", "pondicherry": "Puducherry", "mangalore": "Mangaluru",
}
# The answers the ranking reads. Saving only the name or the email template does not change it.
RANKING_FIELDS = {"city", "grew_up", "target_roles", "interests"}
# The ranking only understands these role names.
KNOWN_TARGET_ROLES = {"engineering", "data", "product", "design", "business", "growth"}


FACT_TABLES = {
    "education": ("user_educations", "institution", "institution_id"),
    "experience": ("user_experiences", "organization", "organization_id"),
    "skill": ("user_skills", "skill", "skill_id"),
}


def fact_table(kind: str) -> tuple[str, str, str]:
    if kind not in FACT_TABLES:
        raise HTTPException(status_code=400, detail="kind must be education, experience or skill")
    return FACT_TABLES[kind]


class ProfileAnswers(BaseModel):
    full_name: str | None = Field(default=None, max_length=MAX_ANSWER_CHARS)
    city: str | None = Field(default=None, max_length=MAX_ANSWER_CHARS)
    grew_up: str | None = Field(default=None, max_length=MAX_ANSWER_CHARS)
    target_roles: list[str] | None = None
    interests: list[str] | None = Field(default=None, max_length=30)
    email_intro: str | None = Field(default=None, max_length=MAX_TEMPLATE_CHARS)
    email_ask: str | None = Field(default=None, max_length=MAX_TEMPLATE_CHARS)
    signature: str | None = Field(default=None, max_length=MAX_TEMPLATE_CHARS)


class NewFact(BaseModel):
    kind: str
    name: str = Field(min_length=1, max_length=MAX_ANSWER_CHARS)


def city_as_in_startup_data(typed_city: str | None) -> str | None:
    # 'Bangalore, Karnataka' -> 'Bengaluru'. The state is written differently in the data, so we keep the city only.
    city = (typed_city or "").split(",")[0].strip()
    return CURRENT_CITY_NAMES.get(city.lower(), city) or None


def tidy_answers(answers: ProfileAnswers) -> dict:
    changed_fields = answers.model_dump(exclude_unset=True)
    for city_field in ("city", "grew_up"):
        if city_field in changed_fields:
            changed_fields[city_field] = city_as_in_startup_data(changed_fields[city_field])
    if "target_roles" in changed_fields:
        changed_fields["target_roles"] = [role for role in changed_fields["target_roles"] or [] if role in KNOWN_TARGET_ROLES]
    if "interests" in changed_fields:
        # "Fintech" and " fintech " are one interest; the first spelling is kept.
        interests_by_lowercase = {}
        for interest in changed_fields["interests"] or []:
            if interest.strip():
                interests_by_lowercase.setdefault(interest.strip().lower(), interest.strip()[:MAX_ANSWER_CHARS])
        changed_fields["interests"] = list(interests_by_lowercase.values())
    for text_field in ("full_name", "email_intro", "email_ask", "signature"):
        if text_field in changed_fields:
            changed_fields[text_field] = (changed_fields[text_field] or "").strip() or None
    return changed_fields


def full_profile(db, user_id: str) -> dict:
    # One query for the profile and all its facts, because every trip to the database is slow.
    return fetch_one(db, """
        select full_name, email, city, grew_up, target_roles, interests, email_intro, email_ask, signature,
               resume_text is not null as has_resume, onboarded_at,
               json_build_object(
                 'educations', (select coalesce(json_agg(fact order by fact.start_year nulls last, fact.id), '[]')
                                from (select user_educations.id, institutions.name, degree, field, start_year, end_year,
                                             origin, evidence
                                      from user_educations join institutions on institutions.id = institution_id
                                      where user_id = :user_id) fact),
                 'experiences', (select coalesce(json_agg(fact order by fact.start_year desc nulls last, fact.id), '[]')
                                 from (select user_experiences.id, organizations.name, title, start_year, end_year,
                                              origin, evidence
                                       from user_experiences join organizations on organizations.id = organization_id
                                       where user_id = :user_id) fact),
                 'skills', (select coalesce(json_agg(fact order by fact.name), '[]')
                            from (select skills.id, skills.name, origin, evidence
                                  from user_skills join skills on skills.id = skill_id
                                  where user_id = :user_id) fact)
               ) as facts
        from profiles where user_id = :user_id""", {"user_id": user_id})


def save_user_facts(db, user_id: str, kind: str, facts: list[dict], origin: str):
    table, entity_type, id_column = fact_table(kind)
    name_field = "name" if kind == "skill" else entity_type
    entity_ids = find_or_create_entities(db, entity_type, [fact[name_field] for fact in facts])
    rows = json.dumps([
        {
            "entity_id": entity_ids[fact[name_field]],
            "detail": fact.get("degree") if kind == "education" else fact.get("title"),
            "field": fact.get("field"),
            "start_year": fact.get("start_year"),
            "end_year": fact.get("end_year"),
            "evidence": fact.get("evidence") or ADDED_BY_USER,
        }
        for fact in facts
    ])
    columns = {
        "education": "institution_id, degree, field, start_year, end_year",
        "experience": "organization_id, title, start_year, end_year",
        "skill": "skill_id",
    }[kind]
    values = {
        "education": "entity_id, detail, field, start_year, end_year",
        "experience": "entity_id, detail, start_year, end_year",
        "skill": "entity_id",
    }[kind]
    params = {"user_id": user_id, "origin": origin, "rows": rows}
    if origin == "resume":
        # The resume version of a fact has more detail, so it replaces the same fact added by hand.
        db.execute(text(f"""
            delete from {table} where user_id = :user_id and origin = 'answer'
              and {id_column} in (select entity_id from jsonb_to_recordset(cast(:rows as jsonb)) as r(entity_id bigint))"""),
            params)
    # Adding by hand something already on the list does nothing.
    db.execute(text(f"""
        insert into {table} (user_id, {columns}, origin, evidence)
        select distinct on (entity_id, detail) :user_id, {values}, cast(:origin as fact_origin), evidence
        from jsonb_to_recordset(cast(:rows as jsonb))
             as r(entity_id bigint, detail text, field text, start_year int, end_year int, evidence text)
        where :origin = 'resume'
           or not exists (select 1 from {table} where user_id = :user_id and {id_column} = r.entity_id)
        on conflict do nothing"""), params)


def read_pdf_text(resume_file: UploadFile) -> str:
    resume_bytes = resume_file.file.read(MAX_RESUME_BYTES + 1)
    if len(resume_bytes) > MAX_RESUME_BYTES:
        raise HTTPException(status_code=413, detail="This file is bigger than 5 MB. Please choose a smaller PDF.")
    try:
        reader = PdfReader(io.BytesIO(resume_bytes))
        if reader.is_encrypted:
            reader.decrypt("")
        resume_text = "\n".join(page.extract_text() or "" for page in reader.pages).strip()
    except (PyPdfError, ValueError, NotImplementedError):
        raise HTTPException(status_code=400, detail="We could not open this PDF. Please export your resume as a PDF again.")
    if not resume_text:
        raise HTTPException(status_code=400, detail="We could not read any text in this PDF. Is it a scanned image?")
    return resume_text[:MAX_RESUME_CHARS]


@router.get("/suggestions")
def name_suggestions(kind: str, search: str, user=Depends(current_user), db=Depends(get_db)):
    table = {"education": "institutions", "experience": "organizations", "skill": "skills"}.get(kind)
    if not table:
        raise HTTPException(status_code=400, detail="kind must be education, experience or skill")
    search = search.strip()[:MAX_ANSWER_CHARS]
    if len(search) < 2:
        return []
    # "IIT Delhi" is stored as "Indian Institute of Technology Delhi", so we search for the full name.
    if kind == "education":
        search = expand_short_school_names(search)
    # The screen pre-selects only names that hold everything typed, so "Zzyzx Labs" is not swapped for "Kalam Labs".
    # The last word is also searched, so "Delhi IIT" still finds the school.
    return fetch_all(db, f"""
        select name, strpos(lower(name), lower(:search)) > 0 as contains_search
        from {table}
        where strpos(lower(name), lower(:search)) > 0
           or strpos(lower(name), lower(split_part(:search, ' ', -1))) > 0
        order by contains_search desc, similarity(name, :search) desc, name limit 8""", {"search": search})


@router.get("")
def get_profile(user=Depends(current_user), db=Depends(get_db)):
    return full_profile(db, user["id"])


@router.put("")
def update_profile(answers: ProfileAnswers, user=Depends(current_user), db=Depends(get_db)):
    changed_fields = tidy_answers(answers)
    if changed_fields:
        # Field names come from the ProfileAnswers model, never from the user, so building this SQL is safe.
        assignments = ", ".join(f"{field} = :{field}" for field in changed_fields)
        db.execute(
            text(f"update profiles set {assignments}, onboarded_at = coalesce(onboarded_at, now()) where user_id = :user_id"),
            {**changed_fields, "user_id": user["id"]},
        )
        if RANKING_FIELDS & changed_fields.keys():
            refresh_ranking(db, user["id"])
    return full_profile(db, user["id"])


# The AI takes several seconds to read a resume, so it runs before a database connection is taken, not while one waits.
@router.post("/resume")
def upload_resume(resume: UploadFile, user=Depends(current_user)):
    resume_text = read_pdf_text(resume)
    facts = extract_resume_facts(resume_text)

    with engine.begin() as db:
        for table, _, _ in FACT_TABLES.values():
            db.execute(text(f"delete from {table} where user_id = :user_id and origin = 'resume'"), {"user_id": user["id"]})
        for kind, key in (("education", "educations"), ("experience", "experiences"), ("skill", "skills")):
            if facts[key]:
                save_user_facts(db, user["id"], kind, facts[key], "resume")

        db.execute(text("update profiles set resume_text = :resume_text where user_id = :user_id"),
                   {"resume_text": resume_text, "user_id": user["id"]})
        refresh_ranking(db, user["id"])
        return full_profile(db, user["id"])


@router.post("/facts")
def add_fact(new_fact: NewFact, user=Depends(current_user), db=Depends(get_db)):
    _, entity_type, _ = fact_table(new_fact.kind)
    name = new_fact.name.strip()
    # "!!!" and "???" would both be stored under an empty name, as if they were the same thing.
    if not make_slug(name):
        raise HTTPException(status_code=400, detail="Please type a name with letters or numbers.")
    # Someone typing "cisco" means "Cisco".
    if name.islower():
        name = name.title()
    name_field = "name" if new_fact.kind == "skill" else entity_type
    save_user_facts(db, user["id"], new_fact.kind, [{name_field: name}], "answer")
    refresh_ranking(db, user["id"])
    return full_profile(db, user["id"])


@router.delete("/facts/{kind}/{fact_id}")
def delete_fact(kind: str, fact_id: int, user=Depends(current_user), db=Depends(get_db)):
    table, _, id_column = fact_table(kind)
    # Skills are stored once per user, so a skill is found by its skill id; schools and jobs by their row id.
    row_column = id_column if kind == "skill" else "id"
    db.execute(text(f"delete from {table} where user_id = :user_id and {row_column} = :fact_id"),
               {"user_id": user["id"], "fact_id": fact_id})
    refresh_ranking(db, user["id"])
    return full_profile(db, user["id"])
