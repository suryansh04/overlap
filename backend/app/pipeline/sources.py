import hashlib

from sqlalchemy import text


def save_source(db, url: str, kind: str, content: str) -> int:
    """Stores a page we read (or refreshes it) and returns its id, so facts can point back to it."""
    return db.execute(
        text("""
        insert into sources (url, kind, content, content_hash)
        values (:url, :kind, :content, :content_hash)
        on conflict (url) do update set content = excluded.content, content_hash = excluded.content_hash, fetched_at = now()
        returning id
        """),
        {"url": url, "kind": kind, "content": content, "content_hash": hashlib.sha256(content.encode()).hexdigest()},
    ).scalar()


def kept_startups(db) -> list[dict]:
    rows = db.execute(text("""
        select startups.id, startups.yc_url, startups.website, organizations.name
        from startups join organizations on organizations.id = startups.organization_id
        where startups.selection in ('rule_in', 'user_added')
        order by startups.id
    """))
    return [dict(row._mapping) for row in rows]
