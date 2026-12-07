import json
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.auth import current_user
from app.db import fetch_all, fetch_one, get_db
from app.drafting import all_drafts, write_draft
from app.sending import send_demo_email

router = APIRouter(prefix="/drafts", tags=["drafts"])

MAX_DRAFTS_PER_REQUEST = 10
MAX_SUBJECT_CHARS = 200
MAX_BODY_CHARS = 5000


class DraftRequest(BaseModel):
    person_ids: list[int] = Field(min_length=1)


class DraftEdit(BaseModel):
    subject: str = Field(min_length=1, max_length=MAX_SUBJECT_CHARS)
    body: str = Field(min_length=1, max_length=MAX_BODY_CHARS)


def users_draft(db, user_id: str, message_id: int) -> dict:
    drafts = all_drafts(db, user_id, message_id=message_id)
    if not drafts:
        raise HTTPException(status_code=404, detail="We could not find this draft.")
    return drafts[0]


def unsent_draft(db, user_id: str, message_id: int) -> dict:
    draft = users_draft(db, user_id, message_id)
    if draft["status"] != "draft":
        raise HTTPException(status_code=400, detail="This email was already sent.")
    return draft


@router.get("")
def list_drafts(status: Literal["draft", "sent"] | None = None, user=Depends(current_user), db=Depends(get_db)):
    return all_drafts(db, user["id"], status)


# One draft per founder. A founder who already has an open draft keeps it, so nothing is written twice.
@router.post("")
def create_drafts(request: DraftRequest, user=Depends(current_user), db=Depends(get_db)):
    person_ids = list(dict.fromkeys(request.person_ids))
    if len(person_ids) > MAX_DRAFTS_PER_REQUEST:
        raise HTTPException(status_code=400, detail=f"Draft at most {MAX_DRAFTS_PER_REQUEST} emails at a time.")
    found_ids = {row["id"] for row in fetch_all(db, "select id from people where id = any(:ids)", {"ids": person_ids})}
    if missing_ids := [person_id for person_id in person_ids if person_id not in found_ids]:
        raise HTTPException(status_code=404, detail=f"We could not find founder {missing_ids[0]}.")

    for person_id in person_ids:
        params = {"user_id": user["id"], "person_id": person_id}
        thread_id = fetch_one(db, """
            insert into threads (user_id, person_id) values (:user_id, :person_id)
            on conflict (user_id, person_id) do update set user_id = excluded.user_id
            returning id""", params)["id"]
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
    unsent_draft(db, user["id"], message_id)
    subject, body = edit.subject.strip(), edit.body.strip()
    if not subject or not body:
        raise HTTPException(status_code=400, detail="An email needs a subject and some text.")
    db.execute(text("update messages set subject = :subject, body = :body, updated_at = now() where id = :id"),
               {"subject": subject, "body": body, "id": message_id})
    return users_draft(db, user["id"], message_id)


@router.delete("/{message_id}")
def delete_draft(message_id: int, user=Depends(current_user), db=Depends(get_db)):
    draft = unsent_draft(db, user["id"], message_id)
    db.execute(text("delete from messages where id = :id"), {"id": message_id})
    # A conversation with nothing sent yet goes too, so the founder shows as not contacted again.
    db.execute(text("""
        delete from threads where id = :thread_id and stage = 'drafted'
          and not exists (select 1 from messages where thread_id = :thread_id)"""), {"thread_id": draft["thread_id"]})
    return all_drafts(db, user["id"], "draft")


@router.post("/{message_id}/regenerate")
def regenerate_draft(message_id: int, user=Depends(current_user), db=Depends(get_db)):
    draft = unsent_draft(db, user["id"], message_id)
    written = write_draft(db, user["id"], draft["person_id"])
    db.execute(text("""
        update messages set subject = :subject, body = :body, facts_used = cast(:facts_used as jsonb), updated_at = now()
        where id = :id"""), {**written, "facts_used": json.dumps(written["facts_used"]), "id": message_id})
    return users_draft(db, user["id"], message_id)


@router.post("/{message_id}/send")
def send_draft(message_id: int, user=Depends(current_user), db=Depends(get_db)):
    draft = unsent_draft(db, user["id"], message_id)
    if not user["email"]:
        raise HTTPException(status_code=400, detail="Your account has no email address to send the demo email to.")
    # Marked as sent first, inside this request's transaction: a second click waits for this one and then
    # finds nothing left to send. If sending fails, the transaction is undone and it is a draft again.
    claimed = fetch_one(db, """
        update messages set status = 'sent', sent_via = 'demo', sent_to = :sent_to, sent_at = now(), updated_at = now()
        where id = :id and status = 'draft' returning id""", {"sent_to": user["email"], "id": message_id})
    if not claimed:
        raise HTTPException(status_code=400, detail="This email was already sent.")

    send_demo_email(user["email"], draft["full_name"], draft["founder_email"], draft["subject"], draft["body"])
    # The first email moves the conversation to 'contacted' (the database trigger does it). A follow-up
    # leaves the stage alone, so a conversation that got a reply doesn't fall back.
    first_stage = "contacted" if draft["stage"] == "drafted" else None
    db.execute(text("""
        insert into thread_events (thread_id, user_id, event_type, to_stage)
        values (:thread_id, :user_id, 'sent', cast(:to_stage as outreach_stage))"""),
        {"thread_id": draft["thread_id"], "user_id": user["id"], "to_stage": first_stage})
    return users_draft(db, user["id"], message_id)
