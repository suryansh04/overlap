from fastapi import APIRouter, Depends, HTTPException, Query

from app.auth import current_user
from app.db import fetch_all, fetch_one, get_db
from app.ranking import refresh_ranking

router = APIRouter(prefix="/people", tags=["people"])

# Daily suggestions skip people already contacted, and show at most this many founders per startup.
MAX_SUGGESTIONS_PER_STARTUP = 2
MAX_SUGGESTIONS = 50
MAX_SEARCH_CHARS = 100

RANKED_PEOPLE_SQL = """
    select matches.rank, matches.score, matches.reasons,
           people.id, people.full_name, people.title, people.avatar_url, people.linkedin_url,
           startups.id as startup_id, organizations.name as startup_name, startups.batch, startups.location,
           startups.origin, startups.funding_round, startups.funding_amount,
           startups.is_hiring, startups.logo_url,
           (select institutions.name from educations join institutions on institutions.id = educations.institution_id
            where educations.person_id = people.id order by educations.end_year desc nulls last limit 1) as university,
           person_best_email.confidence as email_confidence,
           threads.stage
    from matches
    join people on people.id = matches.person_id
    join startups on startups.id = people.startup_id
    join organizations on organizations.id = startups.organization_id
    left join person_best_email on person_best_email.person_id = people.id
    left join threads on threads.person_id = people.id and threads.user_id = :user_id
    where matches.run_id = (select max(id) from match_runs where user_id = :user_id)
      -- A plain text match: a typed "%" or "_" is a character, not a wildcard.
      and (cast(:search as text) is null
           or strpos(lower(people.full_name), lower(:search)) > 0
           or strpos(lower(organizations.name), lower(:search)) > 0)
      and (not :hiring_only or startups.is_hiring)
    order by matches.rank
"""


def ranked_people(db, user_id: str, search: str | None, hiring_only: bool) -> list[dict]:
    params = {"user_id": user_id, "search": search or None, "hiring_only": hiring_only}
    people = fetch_all(db, RANKED_PEOPLE_SQL, params)
    if not people and not fetch_one(db, "select 1 from match_runs where user_id = :user_id", params):
        # A brand-new user has no ranking yet, so we make one now.
        refresh_ranking(db, user_id)
        people = fetch_all(db, RANKED_PEOPLE_SQL, params)
    return people


@router.get("")
def list_people(
    search: str | None = Query(default=None, max_length=MAX_SEARCH_CHARS),
    hiring_only: bool = False,
    user=Depends(current_user),
    db=Depends(get_db),
):
    return ranked_people(db, user["id"], (search or "").strip() or None, hiring_only)


@router.get("/suggested")
def suggested_today(limit: int = Query(default=10, ge=1, le=MAX_SUGGESTIONS), user=Depends(current_user), db=Depends(get_db)):
    suggestions, picks_per_startup = [], {}
    for person in ranked_people(db, user["id"], None, False):
        # Anyone already drafted or emailed is left out, so each day's list is only new people.
        if person["stage"] is not None:
            continue
        if picks_per_startup.get(person["startup_id"], 0) >= MAX_SUGGESTIONS_PER_STARTUP:
            continue
        picks_per_startup[person["startup_id"]] = picks_per_startup.get(person["startup_id"], 0) + 1
        suggestions.append(person)
        if len(suggestions) == limit:
            break
    return suggestions


# One query for the founder, their startup and every fact, because each trip to the database is slow.
@router.get("/{person_id}")
def person_dossier(person_id: int, user=Depends(current_user), db=Depends(get_db)):
    person = fetch_one(db, """
        select people.id, people.full_name, people.title, people.bio, people.avatar_url,
               people.linkedin_url, people.twitter_url,
               person_best_email.address as email, person_best_email.confidence as email_confidence,
               matches.score, matches.rank, matches.reasons,
               threads.id as thread_id, threads.stage,
               (select row_to_json(startup) from (
                    select startups.id, organizations.name, startups.one_liner, startups.description, startups.website,
                           startups.yc_url, startups.batch, startups.team_size, startups.industry, startups.tags,
                           startups.origin, startups.funding_round, startups.funding_amount, startups.funding_date,
                           startups.funding_source_url, startups.careers_url,
                           startups.is_hiring, startups.location, startups.logo_url
                    from startups join organizations on organizations.id = startups.organization_id
                    where startups.id = people.startup_id) startup) as startup,
               (select coalesce(json_agg(fact order by fact.end_year desc nulls last), '[]') from (
                    select institutions.name, degree, field, start_year, end_year, evidence, sources.url as source_url
                    from educations join institutions on institutions.id = educations.institution_id
                    left join sources on sources.id = educations.source_id
                    where educations.person_id = people.id) fact) as educations,
               (select coalesce(json_agg(fact order by fact.start_year desc nulls last), '[]') from (
                    select organizations.name, title, start_year, end_year, evidence, sources.url as source_url
                    from experiences join organizations on organizations.id = experiences.organization_id
                    left join sources on sources.id = experiences.source_id
                    where experiences.person_id = people.id) fact) as experiences,
               (select coalesce(json_agg(fact order by fact.name), '[]') from (
                    select skills.name, evidence, sources.url as source_url
                    from person_skills join skills on skills.id = person_skills.skill_id
                    left join sources on sources.id = person_skills.source_id
                    where person_skills.person_id = people.id) fact) as skills
        from people
        left join person_best_email on person_best_email.person_id = people.id
        left join matches on matches.person_id = people.id
             and matches.run_id = (select max(id) from match_runs where user_id = :user_id)
        left join threads on threads.person_id = people.id and threads.user_id = :user_id
        where people.id = :person_id""", {"person_id": person_id, "user_id": user["id"]})
    if not person:
        raise HTTPException(status_code=404, detail="We could not find this founder.")
    return person
