from zoneinfo import available_timezones

from fastapi import APIRouter, Depends, HTTPException, Query

from app.auth import current_user
from app.db import fetch_one, get_db

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

ACTIVITY_DAYS = 365
# Checked here, not with pg_timezone_names, which is slow to read.
KNOWN_TIMEZONES = available_timezones() | {"UTC"}


@router.get("")
def dashboard(timezone: str = Query(default="UTC", max_length=64), user=Depends(current_user), db=Depends(get_db)):
    if timezone not in KNOWN_TIMEZONES:
        raise HTTPException(status_code=400, detail="Unknown time zone.")
    # One query: the database is far away, so each extra query adds a round trip.
    return fetch_one(db, """
        select
            (select count(*) from messages where user_id = :user_id and status = 'draft') as ready_to_send,
            (select count(*) from messages where user_id = :user_id and status = 'sent') as emails_sent,
            (select coalesce(jsonb_object_agg(stage, count), '{}') from (
                select stage, count(*) as count from threads where user_id = :user_id group by stage) as stage_counts) as stages,
            (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'count', count) order by day), '[]') from (
                select (created_at at time zone :timezone)::date as day, count(*) as count from thread_events
                where user_id = :user_id and created_at > now() - make_interval(days => :days)
                group by 1) as daily) as activity""",
        {"user_id": user["id"], "days": ACTIVITY_DAYS, "timezone": timezone})
