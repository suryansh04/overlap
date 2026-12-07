from fastapi import APIRouter, Depends

from app.db import fetch_all, fetch_one, get_db

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("")
def database_stats(db=Depends(get_db)):
    counts = fetch_one(db, """
        select count(distinct startup_id) as startups,
               count(*) as founders,
               count(*) filter (where id in (select person_id from educations union select person_id from experiences
                                            union select person_id from person_skills)) as founders_with_facts,
               (select count(*) from person_best_email where confidence = 'verified') as verified_emails,
               (select count(*) from person_best_email where confidence not in ('verified', 'none')) as best_guess_emails
        from people""")
    # Biggest teams first, so the hero shows the names visitors most likely know.
    featured_startups = fetch_all(db, """
        select organizations.name, startups.logo_url
        from startups join organizations on organizations.id = startups.organization_id
        where startups.id in (select startup_id from people) and startups.logo_url is not null
        order by startups.team_size desc nulls last""")
    return {**counts, "featured_startups": featured_startups}
