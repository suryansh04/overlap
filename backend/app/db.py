from sqlalchemy import create_engine

from app.config import settings

# pool_pre_ping re-checks old connections, because the Supabase pooler closes idle ones.
engine = create_engine(settings.database_url, pool_pre_ping=True)
