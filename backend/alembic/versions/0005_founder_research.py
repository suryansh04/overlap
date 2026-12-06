"""Extra pages about a founder (launch posts, Hacker News, web search), linked to that founder."""

from alembic import op

revision = "0005"
down_revision = "0004"


def upgrade():
    op.execute("""
    alter type source_kind add value if not exists 'yc_launch';
    alter type source_kind add value if not exists 'hacker_news';
    alter type source_kind add value if not exists 'web_search';

    create table person_sources (
        person_id bigint not null references people (id) on delete cascade,
        source_id bigint not null references sources (id) on delete cascade,
        primary key (person_id, source_id)
    );
    alter table person_sources enable row level security;
    create policy read_only on person_sources for select to authenticated using (true);
    """)


def downgrade():
    # Postgres can't remove enum values, so the new source kinds stay.
    op.execute("drop table person_sources;")
