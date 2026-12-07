from alembic import op

revision = "0014"
down_revision = "0013"


# Aravolta is in Indianapolis, IN, USA. An early sync matched "India" inside "Indianapolis" and saved it.
def upgrade():
    op.execute("""
    delete from startups using organizations
    where startups.organization_id = organizations.id and organizations.slug = 'aravolta' and startups.yc_slug = 'aravolta'
    """)
    op.execute("""
    delete from organizations
    where slug = 'aravolta' and not exists (select 1 from experiences where experiences.organization_id = organizations.id)
      and not exists (select 1 from user_experiences where user_experiences.organization_id = organizations.id)
    """)


def downgrade():
    pass
