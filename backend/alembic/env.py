from alembic import context
from sqlalchemy import create_engine

from app.config import settings

# Our migrations are plain SQL, so Alembic only needs a connection, not models.
engine = create_engine(settings.database_url)

with engine.connect() as connection:
    context.configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()
