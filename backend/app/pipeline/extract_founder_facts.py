"""Reads each founder's bio (and their company page, if we saved one) and stores
their schools, past employers and skills, each with the quote that proves it."""

from sqlalchemy import text

from app.db import engine
from app.fact_extraction import extract_facts, find_or_create_entity, is_quoted_in
from app.text_utils import make_slug

MAX_COMPANY_PAGE_CHARS = 8000


def is_own_startup(organization_name: str, startup_name: str) -> bool:
    """'MedPiper' vs 'MedPiper Technologies, Inc' counts as the same company."""
    organization_slug, startup_slug = make_slug(organization_name), make_slug(startup_name)
    return organization_slug.startswith(startup_slug) or startup_slug.startswith(organization_slug)


def founders_to_process(db) -> list[dict]:
    rows = db.execute(text("""
        select people.id, people.full_name, people.title, people.bio, people.source_id,
               startups.website, organizations.name as startup_name
        from people
        join startups on startups.id = people.startup_id
        join organizations on organizations.id = startups.organization_id
        where startups.selection in ('rule_in', 'user_added') and people.facts_extracted_at is null
        order by people.id
    """))
    return [dict(row._mapping) for row in rows]


def company_page_mentioning(db, website: str | None, first_name: str) -> dict | None:
    if not website:
        return None
    row = db.execute(
        text("""
        select id, content from sources
        where kind = 'firecrawl' and url like rtrim(:website, '/') || '%' and content ilike '%' || :first_name || '%'
        limit 1
        """),
        {"website": website, "first_name": first_name},
    ).first()
    return dict(row._mapping) if row else None


def save_founder_facts(db, founder: dict, facts: dict, source_for_quote):
    db.execute(text("delete from educations where person_id = :id"), {"id": founder["id"]})
    db.execute(text("delete from experiences where person_id = :id"), {"id": founder["id"]})
    db.execute(text("delete from person_skills where person_id = :id"), {"id": founder["id"]})

    for education in facts["educations"]:
        db.execute(
            text("""
            insert into educations (person_id, institution_id, degree, field, start_year, end_year, source_id, evidence)
            values (:person_id, :institution_id, :degree, :field, :start_year, :end_year, :source_id, :evidence)
            """),
            {
                "person_id": founder["id"],
                "institution_id": find_or_create_entity(db, "institution", education["institution"]),
                "degree": education.get("degree"),
                "field": education.get("field"),
                "start_year": education.get("start_year"),
                "end_year": education.get("end_year"),
                "source_id": source_for_quote(education["evidence"]),
                "evidence": education["evidence"],
            },
        )

    for experience in facts["experiences"]:
        # Their own startup isn't a "past employer" we can share with a user.
        if is_own_startup(experience["organization"], founder["startup_name"]):
            continue
        organization_id = find_or_create_entity(db, "organization", experience["organization"])
        db.execute(
            text("""
            insert into experiences (person_id, organization_id, title, start_year, end_year, source_id, evidence)
            values (:person_id, :organization_id, :title, :start_year, :end_year, :source_id, :evidence)
            """),
            {
                "person_id": founder["id"],
                "organization_id": organization_id,
                "title": experience.get("title"),
                "start_year": experience.get("start_year"),
                "end_year": experience.get("end_year"),
                "source_id": source_for_quote(experience["evidence"]),
                "evidence": experience["evidence"],
            },
        )

    for skill in facts["skills"]:
        db.execute(
            text("""
            insert into person_skills (person_id, skill_id, source_id, evidence)
            values (:person_id, :skill_id, :source_id, :evidence) on conflict do nothing
            """),
            {
                "person_id": founder["id"],
                "skill_id": find_or_create_entity(db, "skill", skill["name"]),
                "source_id": source_for_quote(skill["evidence"]),
                "evidence": skill["evidence"],
            },
        )


def extract_founder_facts():
    with engine.connect() as db:
        founders = founders_to_process(db)

    for index, founder in enumerate(founders, start=1):
        with engine.begin() as db:
            bio_text = f"{founder['full_name']}, {founder['title'] or ''}\n{founder['bio'] or ''}"
            company_page = company_page_mentioning(db, founder["website"], founder["full_name"].split()[0])
            page_text = company_page["content"][:MAX_COMPANY_PAGE_CHARS] if company_page else ""

            if founder["bio"] or page_text:
                description = f"{founder['full_name']}, {founder['title'] or 'founder'} at {founder['startup_name']}"
                facts = extract_facts(description, f"{bio_text}\n\n{page_text}".strip())

                # Each fact points to the page its quote came from: the YC bio or the company page.
                def source_for_quote(quote: str) -> int | None:
                    if is_quoted_in(quote, bio_text) or not company_page:
                        return founder["source_id"]
                    return company_page["id"]

                save_founder_facts(db, founder, facts, source_for_quote)
                summary = f"{len(facts['educations'])} schools, {len(facts['experiences'])} jobs, {len(facts['skills'])} skills"
            else:
                summary = "no bio or company page"

            db.execute(text("update people set facts_extracted_at = now() where id = :id"), {"id": founder["id"]})
        print(f"[{index}/{len(founders)}] {founder['full_name']} ({founder['startup_name']}): {summary}")
