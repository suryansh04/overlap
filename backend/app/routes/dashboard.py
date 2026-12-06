"""The numbers on the home screen: drafts waiting, emails sent, conversations by stage, and activity by day."""

from fastapi import APIRouter, Depends

from app.auth import current_user
from app.db import fetch_all, fetch_one, get_db

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

ACTIVITY_DAYS = 365


@router.get("")
def dashboard(user=Depends(current_user), db=Depends(get_db)):
    params = {"user_id": user["id"], "days": ACTIVITY_DAYS}
    counts = fetch_one(db, """
        select count(*) filter (where status = 'draft') as ready_to_send,
               count(*) filter (where status = 'sent') as emails_sent
        from messages where user_id = :user_id""", params)
    stages = fetch_all(db, "select stage, count(*) as count from threads where user_id = :user_id group by stage", params)
    # One row per day with any activity (drafts, sends, stage moves). The app draws the heatmap from it.
    activity = fetch_all(db, """
        select created_at::date as day, count(*) as count from thread_events
        where user_id = :user_id and created_at > now() - make_interval(days => :days)
        group by 1 order by 1""", params)
    return {**counts, "stages": {row["stage"]: row["count"] for row in stages}, "activity": activity}
