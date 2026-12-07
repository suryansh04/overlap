from alembic import op

revision = "0011"
down_revision = "0010"


def upgrade():
    # Startups now come from YC and from funding news, so the YC fields are only there for YC startups.
    op.execute("""
        alter table startups
            alter column yc_id drop not null,
            alter column yc_slug drop not null,
            alter column yc_url drop not null,
            add column origin text not null default 'yc' check (origin in ('yc', 'funded')),
            add column funding_round text,
            add column funding_amount text,
            add column funding_date text,
            add column funding_source_url text,
            add column careers_url text
    """)
    op.execute("alter type source_kind add value if not exists 'funding_news'")


def downgrade():
    pass
