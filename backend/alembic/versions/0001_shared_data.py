"""Shared data: startups, founders, their facts and their emails.

Filled by the CLI scripts. Every signed-in user can read it, nobody can change it from the app.
"""

from alembic import op

revision = "0001"
down_revision = None


def upgrade():
    op.execute("""
    create extension if not exists pg_trgm;

    create type organization_kind as enum ('startup', 'employer', 'other');
    create type startup_selection as enum ('rule_in', 'rule_out', 'user_added', 'user_dropped');
    create type source_kind as enum ('yc_oss', 'yc_page', 'company_site', 'firecrawl');
    create type email_verdict as enum ('valid', 'invalid', 'catch_all', 'unknown', 'published');

    -- Lookup tables: each school, company and skill is stored once,
    -- so "IIT-B" and "IIT Bombay" point to the same row and matching is a simple join.
    create table organizations (
        id bigint generated always as identity primary key,
        name text not null,
        slug text not null unique,
        domain text,
        kind organization_kind not null default 'other'
    );

    create table institutions (
        id bigint generated always as identity primary key,
        name text not null,
        slug text not null unique,
        city text
    );

    create table skills (
        id bigint generated always as identity primary key,
        name text not null,
        slug text not null unique
    );

    create table entity_aliases (
        id bigint generated always as identity primary key,
        entity_type text not null check (entity_type in ('organization', 'institution', 'skill')),
        entity_id bigint not null,
        alias text not null,
        alias_normalised text not null,
        unique (entity_type, alias_normalised)
    );
    create index entity_aliases_trigram_idx on entity_aliases using gin (alias_normalised gin_trgm_ops);

    -- Every page we read, so each fact can point back to where it came from.
    create table sources (
        id bigint generated always as identity primary key,
        url text not null unique,
        kind source_kind not null,
        content_hash text,
        fetched_at timestamptz not null default now()
    );

    create table startups (
        id bigint generated always as identity primary key,
        organization_id bigint not null unique references organizations (id),
        yc_id integer not null unique,
        yc_slug text not null unique,
        yc_url text not null,
        one_liner text,
        description text,
        website text,
        batch text,
        team_size integer,
        industry text,
        subindustry text,
        tags text[] not null default '{}',
        is_hiring boolean not null default false,
        location text,
        logo_url text,
        selection startup_selection not null default 'rule_out',
        selection_reason text,
        search_tsv tsvector generated always as (
            to_tsvector('english',
                coalesce(one_liner, '') || ' ' || coalesce(description, '') || ' ' ||
                coalesce(industry, '') || ' ' || coalesce(subindustry, ''))
        ) stored
    );
    create index startups_search_idx on startups using gin (search_tsv);

    create table people (
        id bigint generated always as identity primary key,
        startup_id bigint not null references startups (id) on delete cascade,
        yc_user_id integer unique,
        full_name text not null,
        title text,
        bio text,
        city text,
        linkedin_url text,
        twitter_url text,
        avatar_url text,
        source_id bigint references sources (id),
        unique (startup_id, full_name)
    );

    -- Founder facts. "evidence" is the exact quote from the source that proves the fact.
    create table educations (
        id bigint generated always as identity primary key,
        person_id bigint not null references people (id) on delete cascade,
        institution_id bigint not null references institutions (id),
        degree text,
        field text,
        start_year integer,
        end_year integer,
        source_id bigint references sources (id),
        evidence text not null
    );

    create table experiences (
        id bigint generated always as identity primary key,
        person_id bigint not null references people (id) on delete cascade,
        organization_id bigint not null references organizations (id),
        title text,
        start_year integer,
        end_year integer,
        source_id bigint references sources (id),
        evidence text not null
    );

    create table person_skills (
        person_id bigint not null references people (id) on delete cascade,
        skill_id bigint not null references skills (id),
        source_id bigint references sources (id),
        evidence text not null,
        primary key (person_id, skill_id)
    );

    -- Email finding. We check each domain once (has mail? accepts everything?),
    -- then guess addresses per founder and keep every verifier answer.
    create table domain_checks (
        domain text primary key,
        has_mx boolean not null,
        is_catch_all boolean,
        checked_at timestamptz not null default now()
    );

    create table email_candidates (
        id bigint generated always as identity primary key,
        person_id bigint not null references people (id) on delete cascade,
        address text not null,
        pattern text not null,
        priority integer not null,
        unique (person_id, address)
    );

    create table email_checks (
        id bigint generated always as identity primary key,
        candidate_id bigint not null references email_candidates (id) on delete cascade,
        verdict email_verdict not null,
        provider text not null,
        raw_status text,
        checked_at timestamptz not null default now()
    );

    -- One best email per founder: a proven address wins, then a catch-all guess, else none.
    create view person_best_email as
    select distinct on (people.id)
        people.id as person_id,
        case
            when email_checks.verdict in ('valid', 'published') then email_candidates.address
            when domain_checks.is_catch_all then first_guess.address
        end as address,
        case
            when email_checks.verdict in ('valid', 'published') then 'verified'
            when domain_checks.is_catch_all then 'catch_all_guess'
            else 'none'
        end as confidence
    from people
    join startups on startups.id = people.startup_id
    join organizations on organizations.id = startups.organization_id
    left join domain_checks on domain_checks.domain = organizations.domain
    left join email_candidates on email_candidates.person_id = people.id
    left join email_checks on email_checks.candidate_id = email_candidates.id
        and email_checks.verdict in ('valid', 'published')
    left join lateral (
        select address from email_candidates first_candidate
        where first_candidate.person_id = people.id
        order by priority limit 1
    ) first_guess on true
    order by people.id, (email_checks.verdict is null), email_candidates.priority;
    """)


def downgrade():
    op.execute("""
    drop view if exists person_best_email;
    drop table if exists email_checks, email_candidates, domain_checks, person_skills, experiences,
        educations, people, startups, sources, entity_aliases, skills, institutions, organizations;
    drop type if exists email_verdict, source_kind, startup_selection, organization_kind;
    """)
