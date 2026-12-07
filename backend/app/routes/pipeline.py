from datetime import date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.auth import current_user
from app.db import fetch_all, fetch_one, get_db

router = APIRouter(prefix="/pipeline", tags=["pipeline"])

MAX_NEXT_STEP_CHARS = 300
MAX_NOTES_CHARS = 5000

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
    # 'drafted' is not here: a conversation leaves it only when its first email is sent.
    stage: Literal["contacted", "replied", "meeting_set", "completed"] | None = None
    # Moving back (for example from 'replied' to 'contacted') must be asked for on purpose.
    reopen: bool = False
    next_step: str | None = Field(default=None, max_length=MAX_NEXT_STEP_CHARS)
    due_date: date | None = None
    meeting_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=MAX_NOTES_CHARS)


@router.get("")
def list_threads(user=Depends(current_user), db=Depends(get_db)):
    return fetch_all(db, THREADS_SQL + " order by threads.updated_at desc", {"user_id": user["id"]})


@router.patch("/{thread_id}")
def update_thread(thread_id: int, update: ThreadUpdate, user=Depends(current_user), db=Depends(get_db)):
    params = {"thread_id": thread_id, "user_id": user["id"]}
    thread = fetch_one(db, "select stage from threads where id = :thread_id and user_id = :user_id", params)
    if not thread:
        raise HTTPException(status_code=404, detail="We could not find this conversation.")
    if update.stage and thread["stage"] == "drafted":
        raise HTTPException(status_code=400, detail="Send the first email before moving this conversation.")

    details = update.model_dump(exclude_unset=True, exclude={"stage", "reopen"})
    for text_field in ("next_step", "notes"):
        if text_field in details:
            details[text_field] = (details[text_field] or "").strip() or None
    if details:
        # Field names come from the ThreadUpdate model, never from the user, so building this SQL is safe.
        assignments = ", ".join(f"{field} = :{field}" for field in details)
        db.execute(text(f"update threads set {assignments}, updated_at = now() where id = :thread_id"), {**details, **params})

    if update.stage:
        try:
            # A savepoint, so a refused move doesn't undo the details saved above.
            with db.begin_nested():
                db.execute(text("""
                    insert into thread_events (thread_id, user_id, event_type, to_stage)
                    values (:thread_id, :user_id, cast(:event_type as thread_event_type), cast(:stage as outreach_stage))"""),
                    {**params, "stage": update.stage, "event_type": "reopened" if update.reopen else "stage_changed"})
        except DBAPIError:
            raise HTTPException(status_code=400, detail="A conversation can only move forward. Reopen it to move it back.")

    return fetch_one(db, THREADS_SQL + " and threads.id = :thread_id", params)


@router.get("/{thread_id}/events")
def thread_history(thread_id: int, user=Depends(current_user), db=Depends(get_db)):
    return fetch_all(db, """
        select event_type, from_stage, to_stage, note, created_at from thread_events
        where thread_id = :thread_id and user_id = :user_id order by created_at""",
        {"thread_id": thread_id, "user_id": user["id"]})
