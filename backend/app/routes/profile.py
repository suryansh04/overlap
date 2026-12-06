"""The user's own profile: resume, onboarding answers, email template, and the facts we match on."""

import io

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy import text

from app.auth import current_user
from app.db import fetch_all, fetch_one, get_db
from app.fact_extraction import extract_facts, find_or_create_entity
from app.ranking import refresh_ranking

router = APIRouter(prefix="/profile", tags=["profile"])

MAX_RESUME_CHARS = 12000
ADDED_BY_USER = "Added by you"


class ProfileAnswers(BaseModel):
    full_name: str | None = None
    city: str | None = None
    grew_up: str | None = None
    target_roles: list[str] | None = None
    interests: list[str] | None = None
    email_intro: str | None = None
    email_ask: str | None = None
    signature: str | None = None


class NewFact(BaseModel):
    kind: str  # education, experience or skill
    name: str
    degree: str | None = None
    title: str | None = None
    start_year: int | None = None
    end_year: int | None = None


def user_facts(db, user_id: str) -> dict:
    params = {"user_id": user_id}
    return {
        "educations": fetch_all(db, """
            select user_educations.id, institutions.name, degree, field, start_year, end_year, origin, evidence
            from user_educations join institutions on institutions.id = user_educations.institution_id
            where user_id = :user_id order by start_year nulls last""", params),
        "experiences": fetch_all(db, """
            select user_experiences.id, organizations.name, title, start_year, end_year, origin, evidence
            from user_experiences join organizations on organizations.id = user_experiences.organization_id
            where user_id = :user_id order by start_year desc nulls last""", params),
        "skills": fetch_all(db, """
            select skills.id, skills.name, origin, evidence
            from user_skills join skills on skills.id = user_skills.skill_id
            where user_id = :user_id order by skills.name""", params),
    }


def full_profile(db, user_id: str) -> dict:
    profile = fetch_one(db, """
        select full_name, email, city, grew_up, target_roles, interests, email_intro, email_ask, signature,
               resume_text is not null as has_resume, onboarded_at
        from profiles where user_id = :user_id""", {"user_id": user_id})
    return {**profile, "facts": user_facts(db, user_id)}


def save_user_fact(db, user_id: str, kind: str, fact: dict, origin: str, evidence: str):
    """Saves one school, job or skill for the user, using the same names as the founder data."""
    params = {"user_id": user_id, "origin": origin, "evidence": evidence}
    if kind == "education":
        db.execute(text("""
            insert into user_educations (user_id, institution_id, degree, field, start_year, end_year, origin, evidence)
            values (:user_id, :entity_id, :degree, :field, :start_year, :end_year, :origin, :evidence)"""), {
            **params, "entity_id": find_or_create_entity(db, "institution", fact["institution"]),
            "degree": fact.get("degree"), "field": fact.get("field"),
            "start_year": fact.get("start_year"), "end_year": fact.get("end_year"),
        })
    elif kind == "experience":
        db.execute(text("""
            insert into user_experiences (user_id, organization_id, title, start_year, end_year, origin, evidence)
            values (:user_id, :entity_id, :title, :start_year, :end_year, :origin, :evidence)"""), {
            **params, "entity_id": find_or_create_entity(db, "organization", fact["organization"]),
            "title": fact.get("title"), "start_year": fact.get("start_year"), "end_year": fact.get("end_year"),
        })
    elif kind == "skill":
        db.execute(text("""
            insert into user_skills (user_id, skill_id, origin, evidence)
            values (:user_id, :entity_id, :origin, :evidence) on conflict do nothing"""), {
            **params, "entity_id": find_or_create_entity(db, "skill", fact["name"]),
        })
    else:
        raise HTTPException(status_code=400, detail="kind must be education, experience or skill")


def read_pdf_text(resume_file: UploadFile) -> str:
    try:
        pages = PdfReader(io.BytesIO(resume_file.file.read())).pages
    except PdfReadError:
        raise HTTPException(status_code=400, detail="Please upload your resume as a PDF.")
    resume_text = "\n".join(page.extract_text() or "" for page in pages).strip()
    if not resume_text:
        raise HTTPException(status_code=400, detail="We could not read any text in this PDF. Is it a scanned image?")
    return resume_text[:MAX_RESUME_CHARS]


@router.get("/suggestions")
def name_suggestions(kind: str, search: str, user=Depends(current_user), db=Depends(get_db)):
    """Names we already know, so "IIT Delhi" typed by the user becomes the same school as in the founder data."""
    table = {"education": "institutions", "experience": "organizations", "skill": "skills"}.get(kind)
    if not table:
        raise HTTPException(status_code=400, detail="kind must be education, experience or skill")
    # We also match the last word typed, so "IIT Delhi" still finds "Indian Institute of Technology Delhi".
    # Closest names come first.
    return fetch_all(db, f"""
        select name from {table}
        where name ilike '%' || :search || '%'
           or name ilike '%' || split_part(:search, ' ', -1) || '%'
        order by similarity(name, :search) desc limit 8""", {"search": search.strip()})


@router.get("")
def get_profile(user=Depends(current_user), db=Depends(get_db)):
    return full_profile(db, user["id"])


@router.put("")
def update_profile(answers: ProfileAnswers, user=Depends(current_user), db=Depends(get_db)):
    changed_fields = answers.model_dump(exclude_unset=True)
    if changed_fields:
        # Field names come from the ProfileAnswers model above, never from the user, so this SQL is safe.
        assignments = ", ".join(f"{field} = :{field}" for field in changed_fields)
        db.execute(
            text(f"update profiles set {assignments}, onboarded_at = coalesce(onboarded_at, now()) where user_id = :user_id"),
            {**changed_fields, "user_id": user["id"]},
        )
        refresh_ranking(db, user["id"])
    return full_profile(db, user["id"])


@router.post("/resume")
def upload_resume(resume: UploadFile, user=Depends(current_user), db=Depends(get_db)):
    """Reads the PDF, asks the AI for schools, jobs and skills (each with a quote), and replaces the old resume facts.
    Facts the user added by hand stay."""
    resume_text = read_pdf_text(resume)
    facts = extract_facts("the person who wrote this resume", resume_text)

    for table in ("user_educations", "user_experiences", "user_skills"):
        db.execute(text(f"delete from {table} where user_id = :user_id and origin = 'resume'"), {"user_id": user["id"]})
    for kind, key in (("education", "educations"), ("experience", "experiences"), ("skill", "skills")):
        for fact in facts[key]:
            save_user_fact(db, user["id"], kind, fact, "resume", fact["evidence"])

    db.execute(text("update profiles set resume_text = :resume_text where user_id = :user_id"),
               {"resume_text": resume_text, "user_id": user["id"]})
    refresh_ranking(db, user["id"])
    return full_profile(db, user["id"])


@router.post("/facts")
def add_fact(new_fact: NewFact, user=Depends(current_user), db=Depends(get_db)):
    fact = {**new_fact.model_dump(), "institution": new_fact.name, "organization": new_fact.name}
    save_user_fact(db, user["id"], new_fact.kind, fact, "answer", ADDED_BY_USER)
    refresh_ranking(db, user["id"])
    return full_profile(db, user["id"])


@router.delete("/facts/{kind}/{fact_id}")
def delete_fact(kind: str, fact_id: int, user=Depends(current_user), db=Depends(get_db)):
    """For skills, fact_id is the skill id. For schools and jobs, it is the row id."""
    table_and_column = {
        "education": ("user_educations", "id"),
        "experience": ("user_experiences", "id"),
        "skill": ("user_skills", "skill_id"),
    }.get(kind)
    if not table_and_column:
        raise HTTPException(status_code=400, detail="kind must be education, experience or skill")
    table, id_column = table_and_column
    db.execute(text(f"delete from {table} where user_id = :user_id and {id_column} = :fact_id"),
               {"user_id": user["id"], "fact_id": fact_id})
    refresh_ranking(db, user["id"])
    return full_profile(db, user["id"])
