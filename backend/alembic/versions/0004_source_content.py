"""Keep the text of each page we read, so facts can be checked against it."""

from alembic import op

revision = "0004"
down_revision = "0003"


def upgrade():
    op.execute("""
    alter table sources add column content text;
    alter table people add column facts_extracted_at timestamptz;
    """)


def downgrade():
    op.execute("""
    alter table people drop column facts_extracted_at;
    alter table sources drop column content;
    """)
