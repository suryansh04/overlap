"""Database rules: who can read what, legal stage moves, and the founder ranking."""

from alembic import op

revision = "0003"
down_revision = "0002"

USER_TABLES = [
    "profiles", "user_educations", "user_experiences", "user_skills", "match_runs",
    "matches", "threads", "messages", "thread_events", "gmail_accounts",
]
SHARED_TABLES = [
    "organizations", "institutions", "skills", "entity_aliases", "sources", "startups", "people",
    "educations", "experiences", "person_skills", "domain_checks", "email_candidates", "email_checks",
]


def upgrade():
    # Row-level security: a user only ever sees their own rows. Shared data is read-only.
    for table in USER_TABLES:
        op.execute(f"""
        alter table {table} enable row level security;
        create policy owner_only on {table} for all to authenticated
            using (user_id = auth.uid()) with check (user_id = auth.uid());
        """)
    for table in SHARED_TABLES:
        op.execute(f"""
        alter table {table} enable row level security;
        create policy read_only on {table} for select to authenticated using (true);
        """)

    op.execute("""
    -- A thread only moves forward: drafted -> contacted -> replied -> meeting set -> completed.
    -- Going back needs an explicit 'reopened' event, so a mis-click can't silently undo progress.
    create function apply_thread_event() returns trigger language plpgsql as $$
    declare
        current_stage outreach_stage;
    begin
        if new.to_stage is null then
            return new;
        end if;

        select stage into current_stage from threads where id = new.thread_id for update;
        new.from_stage := current_stage;

        if new.to_stage = current_stage then
            return new;
        end if;

        if new.event_type <> 'reopened' and not (
               (current_stage = 'drafted' and new.to_stage = 'contacted')
            or (current_stage = 'contacted' and new.to_stage in ('replied', 'completed'))
            or (current_stage = 'replied' and new.to_stage in ('meeting_set', 'completed'))
            or (current_stage = 'meeting_set' and new.to_stage = 'completed')
        ) then
            raise exception 'A thread cannot move from % to %', current_stage, new.to_stage;
        end if;

        update threads set stage = new.to_stage, updated_at = now() where id = new.thread_id;
        return new;
    end $$;

    create trigger thread_events_apply_stage
        before insert on thread_events
        for each row execute function apply_thread_event();

    -- Scores every founder for one user. Each shared fact adds points and becomes a reason
    -- the user can see, like {"kind": "school", "label": "IIT Bombay", "points": 30}.
    create function rank_people(p_user_id uuid, p_weights jsonb)
    returns table (person_id bigint, score integer, reasons jsonb)
    language sql stable as $$
    with
    weights as (
        select
            (p_weights->>'school')::int as school,
            (p_weights->>'same_degree')::int as same_degree,
            (p_weights->>'employer')::int as employer,
            (p_weights->>'skill')::int as skill,
            (p_weights->>'skill_max')::int as skill_max,
            (p_weights->>'interest')::int as interest,
            (p_weights->>'city')::int as city,
            (p_weights->>'hiring')::int as hiring,
            (p_weights->>'role')::int as role,
            (p_weights->>'verified_email')::int as verified_email
    ),
    profile as (
        select * from profiles where user_id = p_user_id
    ),
    candidates as (
        select people.id as person_id, people.title, people.city as person_city,
               startups.is_hiring, startups.location, startups.industry, startups.subindustry, startups.tags
        from people
        join startups on startups.id = people.startup_id
        where startups.selection in ('rule_in', 'user_added')
    ),
    -- The score is the sum of the points inside the reasons, so every bonus and cap lives here.
    school_points as (
        select educations.person_id,
               jsonb_agg(distinct jsonb_build_object(
                   'kind', 'school', 'label', institutions.name,
                   'points', weights.school + case
                       when lower(user_educations.degree) = lower(educations.degree)
                         or (user_educations.start_year <= educations.end_year
                             and educations.start_year <= user_educations.end_year)
                       then weights.same_degree else 0 end)) as reasons
        from educations
        join user_educations on user_educations.institution_id = educations.institution_id
                            and user_educations.user_id = p_user_id
        join institutions on institutions.id = educations.institution_id
        cross join weights
        group by educations.person_id
    ),
    employer_points as (
        select experiences.person_id,
               jsonb_agg(distinct jsonb_build_object(
                   'kind', 'employer', 'label', organizations.name, 'points', weights.employer)) as reasons
        from experiences
        join user_experiences on user_experiences.organization_id = experiences.organization_id
                             and user_experiences.user_id = p_user_id
        join organizations on organizations.id = experiences.organization_id
        cross join weights
        group by experiences.person_id
    ),
    shared_skills as (
        select distinct candidates.person_id, skills.name
        from candidates
        join user_skills on user_skills.user_id = p_user_id
        join skills on skills.id = user_skills.skill_id
        where exists (select 1 from person_skills
                      where person_skills.person_id = candidates.person_id
                        and person_skills.skill_id = user_skills.skill_id)
           or exists (select 1 from unnest(candidates.tags) as tag where lower(tag) = lower(skills.name))
    ),
    -- Only the first few shared skills count, so skills alone can't pass skill_max points.
    skill_points as (
        select numbered.person_id,
               jsonb_agg(jsonb_build_object('kind', 'skill', 'label', numbered.name, 'points', weights.skill)) as reasons
        from (
            select shared_skills.*, row_number() over (partition by person_id order by name) as skill_number
            from shared_skills
        ) as numbered
        cross join weights
        where numbered.skill_number * weights.skill <= weights.skill_max
        group by numbered.person_id
    ),
    interest_matches as (
        select candidates.person_id, min(interest) as interest
        from candidates, profile, unnest(profile.interests) as interest
        where lower(interest) = any (select lower(tag) from unnest(candidates.tags) as tag)
           or candidates.industry ilike '%' || interest || '%'
           or candidates.subindustry ilike '%' || interest || '%'
        group by candidates.person_id
    ),
    scored as (
        select
            candidates.person_id,
            coalesce(school_points.reasons, '[]')
            || coalesce(employer_points.reasons, '[]')
            || coalesce(skill_points.reasons, '[]')
            || case when interest_matches.person_id is not null then jsonb_build_array(jsonb_build_object(
                   'kind', 'interest', 'label', interest_matches.interest, 'points', weights.interest)) else '[]' end
            || case when same_city then jsonb_build_array(jsonb_build_object(
                   'kind', 'city', 'label', coalesce(candidates.person_city, candidates.location), 'points', weights.city)) else '[]' end
            || case when candidates.is_hiring then jsonb_build_array(jsonb_build_object(
                   'kind', 'hiring', 'label', 'Hiring now', 'points', weights.hiring)) else '[]' end
            || case when role_fits then jsonb_build_array(jsonb_build_object(
                   'kind', 'role', 'label', candidates.title, 'points', weights.role)) else '[]' end
            as reasons,
            case when has_verified_email then weights.verified_email else 0 end as hidden_points
        from candidates
        cross join weights
        cross join profile
        left join school_points on school_points.person_id = candidates.person_id
        left join employer_points on employer_points.person_id = candidates.person_id
        left join skill_points on skill_points.person_id = candidates.person_id
        left join interest_matches on interest_matches.person_id = candidates.person_id
        cross join lateral (
            select
                coalesce(
                    (profile.city is not null and (candidates.person_city ilike '%' || profile.city || '%'
                                                 or candidates.location ilike '%' || profile.city || '%'))
                 or (profile.grew_up is not null and candidates.location ilike '%' || profile.grew_up || '%'),
                 false) as same_city,
                exists (
                    select 1 from unnest(profile.target_roles) as target_role
                    where (target_role in ('engineering', 'data') and candidates.title ~* '(cto|tech|engineer)')
                       or (target_role in ('product', 'design') and candidates.title ~* '(ceo|product|design)')
                       or (target_role in ('business', 'growth') and candidates.title ~* '(ceo|coo|business|growth|sales)')
                ) as role_fits,
                exists (
                    select 1 from person_best_email
                    where person_best_email.person_id = candidates.person_id
                      and person_best_email.confidence = 'verified'
                ) as has_verified_email
        ) as flags
    )
    select
        scored.person_id,
        least(100, scored.hidden_points + (
            select coalesce(sum((reason->>'points')::int), 0) from jsonb_array_elements(scored.reasons) as reason
        ))::int as score,
        (select coalesce(jsonb_agg(reason order by (reason->>'points')::int desc), '[]')
         from jsonb_array_elements(scored.reasons) as reason) as reasons
    from scored
    $$;
    """)


def downgrade():
    op.execute("""
    drop function if exists rank_people(uuid, jsonb);
    drop trigger if exists thread_events_apply_stage on thread_events;
    drop function if exists apply_thread_event();
    """)
    for table in USER_TABLES:
        op.execute(f"drop policy if exists owner_only on {table}; alter table {table} disable row level security;")
    for table in SHARED_TABLES:
        op.execute(f"drop policy if exists read_only on {table}; alter table {table} disable row level security;")
