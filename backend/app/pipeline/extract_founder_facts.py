"""Reads each founder's bio, their company page and any research pages linked to them,
and stores their schools, past employers and skills, each with the quote that proves it."""

from sqlalchemy import text

from app.db import engine
from app.fact_extraction import extract_facts, find_or_create_entity, is_quoted_in
from app.text_utils import first_and_last_name, make_slug, passages_mentioning

# Free AI plans allow only a few thousand tokens a minute, so we send only the parts that name the founder.
MAX_CHARS_PER_PAGE = 3000
MAX_CHARS_PER_FOUNDER = 9000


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


def pages_about_founder(db, founder: dict) -> list[dict]:
    """Their company page (if it names them) and every research page linked to them."""
    rows = db.execute(
        text("""
        select id, content from sources
        where kind = 'firecrawl' and url like rtrim(:website, '/') || '%' and content ilike '%' || :first_name || '%'
        union
        select sources.id, sources.content from person_sources join sources on sources.id = person_sources.source_id
        where person_sources.person_id = :person_id
        """),
        {"website": founder["website"] or "-", "first_name": founder["full_name"].split()[0], "person_id": founder["id"]},
    )
    return [dict(row._mapping) for row in rows]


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
            founder_names = first_and_last_name(founder["full_name"])
            texts_by_source = [(founder["source_id"], bio_text)] + [
                (page["id"], passages_mentioning(page["content"], founder_names, MAX_CHARS_PER_PAGE))
                for page in pages_about_founder(db, founder)
            ]
            texts_by_source = [(source_id, page_text) for source_id, page_text in texts_by_source if page_text]

            if founder["bio"] or len(texts_by_source) > 1:
                description = f"{founder['full_name']}, {founder['title'] or 'founder'} at {founder['startup_name']}"
                all_text = "\n\n".join(page_text for _, page_text in texts_by_source)[:MAX_CHARS_PER_FOUNDER]
                facts = extract_facts(description, all_text)

                # Each fact points to the page its quote came from.
                def source_for_quote(quote: str) -> int | None:
                    return next(
                        (source_id for source_id, page_text in texts_by_source if is_quoted_in(quote, page_text)),
                        founder["source_id"],
                    )

                save_founder_facts(db, founder, facts, source_for_quote)
                summary = f"{len(facts['educations'])} schools, {len(facts['experiences'])} jobs, {len(facts['skills'])} skills"
            else:
                summary = "no bio or pages about them"

            db.execute(text("update people set facts_extracted_at = now() where id = :id"), {"id": founder["id"]})
        print(f"[{index}/{len(founders)}] {founder['full_name']} ({founder['startup_name']}): {summary}")
