"""User data: profile, facts, rankings and outreach threads.

Each row belongs to one signed-in user (Supabase auth.users).
"""

from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade():
    op.execute("""
    create type fact_origin as enum ('resume', 'answer');
    create type outreach_stage as enum ('drafted', 'contacted', 'replied', 'meeting_set', 'completed');
    create type message_kind as enum ('initial', 'follow_up');
    create type message_status as enum ('draft', 'sent');
    create type send_channel as enum ('demo', 'gmail');
    create type thread_event_type as enum ('drafted', 'sent', 'stage_changed', 'note', 'reopened');

    create table profiles (
        user_id uuid primary key references auth.users (id) on delete cascade,
        full_name text,
        email text not null,
        city text,
        grew_up text,
        target_roles text[] not null default '{}',
        interests text[] not null default '{}',
        resume_path text,
        resume_text text,
        email_intro text,
        email_ask text,
        signature text,
        onboarded_at timestamptz,
        created_at timestamptz not null default now()
    );

    -- Same shape as the founder fact tables, so matching is a join on the same ids.
    create table user_educations (
        id bigint generated always as identity primary key,
        user_id uuid not null references profiles (user_id) on delete cascade,
        institution_id bigint not null references institutions (id),
        degree text,
        field text,
        start_year integer,
        end_year integer,
        origin fact_origin not null,
        evidence text not null
    );

    create table user_experiences (
        id bigint generated always as identity primary key,
        user_id uuid not null references profiles (user_id) on delete cascade,
        organization_id bigint not null references organizations (id),
        title text,
        start_year integer,
        end_year integer,
        origin fact_origin not null,
        evidence text not null
    );

    create table user_skills (
        user_id uuid not null references profiles (user_id) on delete cascade,
        skill_id bigint not null references skills (id),
        origin fact_origin not null,
        evidence text not null,
        primary key (user_id, skill_id)
    );

    -- Each ranking run keeps the weights it used, so any ranking can be explained later.
    create table match_runs (
        id bigint generated always as identity primary key,
        user_id uuid not null references profiles (user_id) on delete cascade,
        weights jsonb not null,
        created_at timestamptz not null default now()
    );

    create table matches (
        run_id bigint not null references match_runs (id) on delete cascade,
        user_id uuid not null references profiles (user_id) on delete cascade,
        person_id bigint not null references people (id) on delete cascade,
        score integer not null,
        rank integer not null,
        reasons jsonb not null default '[]',
        primary key (run_id, person_id)
    );
    create index matches_run_rank_idx on matches (run_id, rank);

    -- One thread per user and founder. It holds the emails and the pipeline stage.
    create table threads (
        id bigint generated always as identity primary key,
        user_id uuid not null references profiles (user_id) on delete cascade,
        person_id bigint not null references people (id) on delete cascade,
        stage outreach_stage not null default 'drafted',
        next_step text,
        due_date date,
        meeting_at timestamptz,
        notes text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (user_id, person_id)
    );
    create index threads_user_stage_idx on threads (user_id, stage);

    create table messages (
        id bigint generated always as identity primary key,
        thread_id bigint not null references threads (id) on delete cascade,
        user_id uuid not null references profiles (user_id) on delete cascade,
        kind message_kind not null default 'initial',
        subject text not null,
        body text not null,
        facts_used jsonb not null default '[]',
        status message_status not null default 'draft',
        sent_via send_channel,
        sent_to text,
        sent_at timestamptz,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
    );

    -- Every stage change and send, in order. Feeds the pipeline history and the dashboard heatmap.
    create table thread_events (
        id bigint generated always as identity primary key,
        thread_id bigint not null references threads (id) on delete cascade,
        user_id uuid not null references profiles (user_id) on delete cascade,
        event_type thread_event_type not null,
        from_stage outreach_stage,
        to_stage outreach_stage,
        note text,
        created_at timestamptz not null default now()
    );
    create index thread_events_user_time_idx on thread_events (user_id, created_at);

    create table gmail_accounts (
        user_id uuid primary key references profiles (user_id) on delete cascade,
        email text not null,
        encrypted_refresh_token text not null,
        connected_at timestamptz not null default now()
    );
    """)


def downgrade():
    op.execute("""
    drop table if exists gmail_accounts, thread_events, messages, threads, matches, match_runs,
        user_skills, user_experiences, user_educations, profiles;
    drop type if exists thread_event_type, send_channel, message_status, message_kind,
        outreach_stage, fact_origin;
    """)
