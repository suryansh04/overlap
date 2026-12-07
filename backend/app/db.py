from sqlalchemy import create_engine, text

from app.config import settings

# The Supabase pooler allows 15 connections in all; 7 per process leaves room for a second server.
engine = create_engine(settings.database_url, pool_pre_ping=True, pool_size=4, max_overflow=3)


def get_db():
    with engine.begin() as db:
        yield db


def fetch_all(db, sql: str, params: dict | None = None) -> list[dict]:
    return [dict(row._mapping) for row in db.execute(text(sql), params or {})]


def fetch_one(db, sql: str, params: dict | None = None) -> dict | None:
    row = db.execute(text(sql), params or {}).first()
    return dict(row._mapping) if row else None
