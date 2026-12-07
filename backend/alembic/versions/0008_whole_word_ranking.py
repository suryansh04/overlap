from alembic import op

revision = "0008"
down_revision = "0007"


def upgrade():
    op.execute(r"""
    -- True when the needle appears in the text as whole words: "AI" is in "B2B -> AI", not in "Retail".
    create or replace function has_whole_words(haystack text, needle text) returns boolean
    language sql immutable as $$
        select haystack ~* ('(^|[^[:alnum:]])'
                            || regexp_replace(needle, '([.^$|?*+()\[\]{}\\])', '\\\1', 'g')
                            || '($|[^[:alnum:]])')
    $$;

    create or replace function rank_people(p_user_id uuid, p_weights jsonb)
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
    -- The words that tell us a founder fits each role the user can pick.
    role_patterns (role, pattern) as (
        values
            ('engineering', '\m(cto|engineer\w*|developer|software|technical|tech lead|researcher)\M'),
            ('data', '\m(data|analytics|machine learning|researcher|cto)\M'),
            ('product', '\m(ceo|cpo|product)\M'),
            ('design', '\m(design\w*|ux|ui)\M'),
            ('business', '\m(ceo|coo|business|sales|consultant|operations)\M'),
            ('growth', '\m(growth|marketing|sales)\M')
    ),
    candidates as (
        select people.id as person_id, people.title, people.city as person_city,
               startups.is_hiring, startups.location, startups.industry, startups.subindustry, startups.tags,
               array[people.title] || coalesce(
                   (select array_agg(experiences.title) from experiences
                    where experiences.person_id = people.id and experiences.title is not null), '{}') as role_titles
        from people
        join startups on startups.id = people.startup_id
        where startups.selection in ('rule_in', 'user_added')
    ),
    -- The score is the sum of the points inside the reasons, so every bonus and cap lives here.
    school_points as (
        select per_school.person_id,
               jsonb_agg(jsonb_build_object('kind', 'school', 'label', per_school.name, 'points', per_school.points)) as reasons
        from (
            select educations.person_id, institutions.name,
                   max(weights.school + case
                       when lower(user_educations.degree) = lower(educations.degree)
                         or (user_educations.start_year <= educations.end_year
                             and educations.start_year <= user_educations.end_year)
                       then weights.same_degree else 0 end) as points
            from educations
            join user_educations on user_educations.institution_id = educations.institution_id
                                and user_educations.user_id = p_user_id
            join institutions on institutions.id = educations.institution_id
            cross join weights
            group by educations.person_id, institutions.name
        ) as per_school
        group by per_school.person_id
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
           or has_whole_words(candidates.industry, interest)
           or has_whole_words(candidates.subindustry, interest)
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
            || case when role_title is not null then jsonb_build_array(jsonb_build_object(
                   'kind', 'role', 'label', role_title, 'points', weights.role)) else '[]' end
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
                    exists (
                        select 1 from unnest(array[profile.city, profile.grew_up]) as user_city
                        where user_city is not null
                          and (has_whole_words(candidates.person_city, user_city)
                               or has_whole_words(candidates.location, user_city))),
                    false) as same_city,
                (select role_title from unnest(candidates.role_titles) as role_title
                 join role_patterns on role_patterns.role = any (profile.target_roles)
                 where role_title ~* role_patterns.pattern
                 limit 1) as role_title,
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
    pass
