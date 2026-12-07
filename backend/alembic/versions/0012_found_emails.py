from alembic import op

revision = "0012"
down_revision = "0011"


def upgrade():
    # One best email per founder. A proven address wins. Next comes an address found outside our own search
    # (SignalHire) that a check could not prove, then a guess at a domain that accepts every address.
    # Both of those are "unconfirmed": the founder may use them, but no check says so.
    op.execute("""
    create or replace view person_best_email as
    select
        people.id as person_id,
        coalesce(proven.address, found.address, case when domain_checks.is_catch_all then first_guess.address end) as address,
        case
            when proven.address is not null then 'verified'
            when found.address is not null or domain_checks.is_catch_all then 'catch_all_guess'
            else 'none'
        end as confidence
    from people
    join startups on startups.id = people.startup_id
    join organizations on organizations.id = startups.organization_id
    left join domain_checks on domain_checks.domain = organizations.domain
    left join lateral (
        select email_candidates.address from email_candidates
        join email_checks on email_checks.candidate_id = email_candidates.id
        where email_candidates.person_id = people.id and email_checks.verdict in ('valid', 'published')
        order by email_candidates.priority limit 1
    ) proven on true
    left join lateral (
        select address from email_candidates
        where person_id = people.id and pattern = 'signalhire'
        order by priority limit 1
    ) found on true
    left join lateral (
        select address from email_candidates
        where person_id = people.id
        order by priority limit 1
    ) first_guess on true
    """)
    # YC lists Nimit Mehra as a co-founder of Zeo Route Planner; the YC page we read only named Ritesh Singh.
    op.execute("""
    insert into people (startup_id, full_name, title, source_id)
    select startups.id, 'Nimit Mehra', 'Co-Founder', sources.id
    from startups join organizations on organizations.id = startups.organization_id
    join sources on sources.url = startups.yc_url
    where organizations.name = 'Zeo Route Planner'
    on conflict (startup_id, full_name) do nothing
    """)


def downgrade():
    pass
