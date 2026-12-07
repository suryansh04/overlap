from alembic import op

revision = "0013"
down_revision = "0012"

# No work email was found for these founders, so no one can write to them. Six have only a personal address,
# which the app does not show; RecordBook has no website and SpadeWorks' domain no longer exists.
FOUNDERS_WITHOUT_EMAIL = [
    ("Balakrishna Balasubramanian", "Fieldproxy"),
    ("Raghavendra Parvataraju", "Graph AI"),
    ("Tamanjit Bindra", "Kaagaz"),
    ("Pranay Suyash", "MedPiper Technologies, Inc"),
    ("Abhishek Choudhary", "RecordBook"),
    ("Vamsee Koneru", "SpadeWorks"),
    ("Dr. Sairam Reddy Palicherla", "UrbanKisaan"),
    ("Ritesh Singh", "Zeo Route Planner"),
]


def upgrade():
    for full_name, startup_name in FOUNDERS_WITHOUT_EMAIL:
        op.execute(f"""
        delete from people using startups, organizations
        where people.startup_id = startups.id and startups.organization_id = organizations.id
          and people.full_name = '{full_name}' and organizations.name = '{startup_name}'
        """)


def downgrade():
    pass
