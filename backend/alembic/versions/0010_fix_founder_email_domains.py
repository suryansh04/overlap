from alembic import op

revision = "0010"
down_revision = "0009"


def upgrade():
    # MedPiper moved to OrbitCover (its site names MedPiper); medpiper.com no longer exists.
    op.execute("update organizations set domain = 'orbitcover.com' where domain = 'medpiper.com'")
    # RecordBook listed its Play Store page as its website, so guesses went to @play.google.com.
    op.execute("update organizations set domain = null where domain = 'play.google.com'")
    # Guesses at a domain the startup no longer uses must not be shown as its address.
    op.execute("""
        delete from email_candidates using people, startups, organizations
        where email_candidates.person_id = people.id and people.startup_id = startups.id
          and startups.organization_id = organizations.id
          and split_part(email_candidates.address, '@', 2) is distinct from organizations.domain
    """)


def downgrade():
    pass
