"""Email drafts: write them, edit them, write them again, and send them (demo mode)."""

import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text

from app.auth import current_user
from app.db import fetch_one, get_db
from app.drafting import all_drafts, write_draft
from app.sending import send_demo_email

router = APIRouter(prefix="/drafts", tags=["drafts"])

MAX_DRAFTS_PER_REQUEST = 10


class DraftRequest(BaseModel):
    person_ids: list[int]


class DraftEdit(BaseModel):
    subject: str
    body: str


def users_draft(db, user_id: str, message_id: int) -> dict:
    draft = next((draft for draft in all_drafts(db, user_id) if draft["id"] == message_id), None)
    if not draft:
        raise HTTPException(status_code=404, detail="We could not find this draft.")
    return draft


def save_written_draft(db, message_id: int, written: dict):
    db.execute(text("""
        update messages set subject = :subject, body = :body, facts_used = cast(:facts_used as jsonb), updated_at = now()
        where id = :id"""), {**written, "facts_used": json.dumps(written["facts_used"]), "id": message_id})


@router.get("")
def list_drafts(status: str | None = None, user=Depends(current_user), db=Depends(get_db)):
    """status: 'draft' for the Drafts tab, 'sent' for the Outbox. Leave it out for both."""
    return all_drafts(db, user["id"], status)


@router.post("")
def create_drafts(request: DraftRequest, user=Depends(current_user), db=Depends(get_db)):
    """One draft per founder. A founder who already has an open draft keeps it, so nothing is written twice."""
    if len(request.person_ids) > MAX_DRAFTS_PER_REQUEST:
        raise HTTPException(status_code=400, detail=f"Draft at most {MAX_DRAFTS_PER_REQUEST} emails at a time.")

    for person_id in request.person_ids:
        params = {"user_id": user["id"], "person_id": person_id}
        if not fetch_one(db, "select 1 from people where id = :person_id", params):
            raise HTTPException(status_code=404, detail=f"We could not find founder {person_id}.")
        db.execute(text("insert into threads (user_id, person_id) values (:user_id, :person_id) on conflict do nothing"), params)
        thread_id = fetch_one(db, "select id from threads where user_id = :user_id and person_id = :person_id", params)["id"]
        if fetch_one(db, "select 1 from messages where thread_id = :thread_id and status = 'draft'", {"thread_id": thread_id}):
            continue

        written = write_draft(db, user["id"], person_id)
        db.execute(text("""
            insert into messages (thread_id, user_id, subject, body, facts_used)
            values (:thread_id, :user_id, :subject, :body, cast(:facts_used as jsonb))"""),
            {**written, "facts_used": json.dumps(written["facts_used"]), "thread_id": thread_id, "user_id": user["id"]})
        db.execute(text("insert into thread_events (thread_id, user_id, event_type) values (:thread_id, :user_id, 'drafted')"),
                   {"thread_id": thread_id, "user_id": user["id"]})
    return all_drafts(db, user["id"], "draft")


@router.get("/{message_id}")
def get_draft(message_id: int, user=Depends(current_user), db=Depends(get_db)):
    return users_draft(db, user["id"], message_id)


@router.put("/{message_id}")
def edit_draft(message_id: int, edit: DraftEdit, user=Depends(current_user), db=Depends(get_db)):
    draft = users_draft(db, user["id"], message_id)
    if draft["status"] != "draft":
        raise HTTPException(status_code=400, detail="This email was already sent.")
    db.execute(text("update messages set subject = :subject, body = :body, updated_at = now() where id = :id"),
               {"subject": edit.subject, "body": edit.body, "id": message_id})
    return users_draft(db, user["id"], message_id)


@router.post("/{message_id}/regenerate")
def regenerate_draft(message_id: int, user=Depends(current_user), db=Depends(get_db)):
    draft = users_draft(db, user["id"], message_id)
    if draft["status"] != "draft":
        raise HTTPException(status_code=400, detail="This email was already sent.")
    save_written_draft(db, message_id, write_draft(db, user["id"], draft["person_id"]))
    return users_draft(db, user["id"], message_id)


@router.post("/{message_id}/send")
def send_draft(message_id: int, user=Depends(current_user), db=Depends(get_db)):
    draft = users_draft(db, user["id"], message_id)
    if draft["status"] != "draft":
        raise HTTPException(status_code=400, detail="This email was already sent.")

    sent_to = send_demo_email(user["email"], draft["full_name"], draft["founder_email"], draft["subject"], draft["body"])
    db.execute(text("""
        update messages set status = 'sent', sent_via = 'demo', sent_to = :sent_to, sent_at = now(), updated_at = now()
        where id = :id"""), {"sent_to": sent_to, "id": message_id})
    # The database trigger moves the thread to 'contacted' when this event is saved.
    db.execute(text("""
        insert into thread_events (thread_id, user_id, event_type, to_stage)
        values (:thread_id, :user_id, 'sent', 'contacted')"""), {"thread_id": draft["thread_id"], "user_id": user["id"]})
    return users_draft(db, user["id"], message_id)
