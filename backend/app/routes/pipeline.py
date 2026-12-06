"""Outreach tracking: each founder the user emailed, and where that conversation stands."""

from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.auth import current_user
from app.db import fetch_all, fetch_one, get_db

router = APIRouter(prefix="/pipeline", tags=["pipeline"])

THREADS_SQL = """
    select threads.id, threads.stage, threads.next_step, threads.due_date, threads.meeting_at, threads.notes,
           threads.updated_at, people.id as person_id, people.full_name, people.title, people.avatar_url,
           organizations.name as startup_name, startups.logo_url,
           (select max(sent_at) from messages where thread_id = threads.id) as last_sent_at
    from threads
    join people on people.id = threads.person_id
    join startups on startups.id = people.startup_id
    join organizations on organizations.id = startups.organization_id
    where threads.user_id = :user_id and threads.stage <> 'drafted'
"""


class ThreadUpdate(BaseModel):
    stage: str | None = None
    # Moving back (for example from 'replied' to 'contacted') must be asked for on purpose.
    reopen: bool = False
    next_step: str | None = None
    due_date: date | None = None
    meeting_at: datetime | None = None
    notes: str | None = None


@router.get("")
def list_threads(user=Depends(current_user), db=Depends(get_db)):
    """Every contacted founder, newest change first. The app groups them into columns by stage."""
    return fetch_all(db, THREADS_SQL + " order by threads.updated_at desc", {"user_id": user["id"]})


@router.patch("/{thread_id}")
def update_thread(thread_id: int, update: ThreadUpdate, user=Depends(current_user), db=Depends(get_db)):
    params = {"thread_id": thread_id, "user_id": user["id"]}
    if not fetch_one(db, "select 1 from threads where id = :thread_id and user_id = :user_id", params):
        raise HTTPException(status_code=404, detail="We could not find this conversation.")

    details = update.model_dump(exclude_unset=True, exclude={"stage", "reopen"})
    if details:
        # Field names come from the ThreadUpdate model above, never from the user, so this SQL is safe.
        assignments = ", ".join(f"{field} = :{field}" for field in details)
        db.execute(text(f"update threads set {assignments}, updated_at = now() where id = :thread_id"), {**details, **params})

    if update.stage:
        try:
            # A savepoint, so a refused move doesn't undo the details saved above.
            with db.begin_nested():
                db.execute(text("""
                    insert into thread_events (thread_id, user_id, event_type, to_stage)
                    values (:thread_id, :user_id, :event_type, cast(:stage as outreach_stage))"""),
                    {**params, "stage": update.stage, "event_type": "reopened" if update.reopen else "stage_changed"})
        except DBAPIError as error:
            # The database refuses moves that skip back without 'reopen', and unknown stage names.
            raise HTTPException(status_code=400, detail=str(error.orig).split("\n")[0])

    return fetch_one(db, THREADS_SQL + " and threads.id = :thread_id", params)


@router.get("/{thread_id}/events")
def thread_history(thread_id: int, user=Depends(current_user), db=Depends(get_db)):
    return fetch_all(db, """
        select event_type, from_stage, to_stage, note, created_at from thread_events
        where thread_id = :thread_id and user_id = :user_id order by created_at""",
        {"thread_id": thread_id, "user_id": user["id"]})
