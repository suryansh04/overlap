from alembic import op

revision = "0009"
down_revision = "0008"


def upgrade():
    # The saved photo links were signed and expired after an hour; the same pictures are public without the signature.
    op.execute("update people set avatar_url = split_part(avatar_url, '?', 1) where avatar_url like '%?%'")


def downgrade():
    pass
