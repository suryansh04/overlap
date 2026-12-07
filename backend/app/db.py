from sqlalchemy import create_engine, text

from app.config import settings

# pool_pre_ping re-checks old connections, because the Supabase pooler closes idle ones.
# The pooler allows 15 connections in all. At most 7 per process keeps the live server and one local copy under
# that; a busy moment then waits a little for a free connection instead of failing.
engine = create_engine(settings.database_url, pool_pre_ping=True, pool_size=4, max_overflow=3)


# One transaction per API request: everything in it is saved together, or nothing is.
def get_db():
    with engine.begin() as db:
        yield db


def fetch_all(db, sql: str, params: dict | None = None) -> list[dict]:
    return [dict(row._mapping) for row in db.execute(text(sql), params or {})]


def fetch_one(db, sql: str, params: dict | None = None) -> dict | None:
    row = db.execute(text(sql), params or {}).first()
    return dict(row._mapping) if row else None
