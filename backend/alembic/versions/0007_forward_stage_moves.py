"""A conversation may jump forward any number of stages (a reply that books a call goes from contacted
straight to meeting set). Going back still needs a 'reopened' event. Only ranking runs still in use keep their matches."""

from alembic import op

revision = "0007"
down_revision = "0006"


def upgrade():
    op.execute("""
    create or replace function apply_thread_event() returns trigger language plpgsql as $$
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

        -- Enum values compare in the order they were declared: drafted < contacted < ... < completed.
        if new.event_type <> 'reopened' and new.to_stage < current_stage then
            raise exception 'A conversation can only move forward. Reopen it to move it back.';
        end if;

        update threads set stage = new.to_stage, updated_at = now() where id = new.thread_id;
        return new;
    end $$;

    delete from matches
    where run_id not in (select max(id) from match_runs group by user_id);
    """)


def downgrade():
    pass
