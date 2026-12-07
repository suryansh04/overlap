import hashlib

from sqlalchemy import text


def save_source(db, url: str, kind: str, content: str) -> int:
    return db.execute(
        text("""
        insert into sources (url, kind, content, content_hash)
        values (:url, :kind, :content, :content_hash)
        on conflict (url) do update set content = excluded.content, content_hash = excluded.content_hash, fetched_at = now()
        returning id
        """),
        {"url": url, "kind": kind, "content": content, "content_hash": hashlib.sha256(content.encode()).hexdigest()},
    ).scalar()


# origin "funded" limits a run to the startups from funding news, so the YC ones are not paid for again.
def kept_startups(db, origin: str | None = None) -> list[dict]:
    rows = db.execute(text("""
        select startups.id, startups.yc_url, startups.website, organizations.name
        from startups join organizations on organizations.id = startups.organization_id
        where startups.selection in ('rule_in', 'user_added') and (cast(:origin as text) is null or startups.origin = :origin)
        order by startups.id
    """), {"origin": origin})
    return [dict(row._mapping) for row in rows]
