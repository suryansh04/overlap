# The brief says never to email real founders: every email goes to the signed-in user,
# and the server picks the recipient, so nothing the browser sends can change it.
# Brevo's web API is used instead of Gmail over SMTP, because Render's free servers block the SMTP ports.

import httpx
from fastapi import HTTPException

from app.config import settings

BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email"


def send_demo_email(user_email: str, founder_name: str, founder_email: str | None, subject: str, body: str) -> str:
    if not settings.brevo_api_key or not settings.demo_sender_email:
        raise HTTPException(status_code=503, detail="The demo sender is not set up yet (BREVO_API_KEY and DEMO_SENDER_EMAIL).")

    real_recipient = founder_email or "no email found yet"
    email = {
        "sender": {"name": "Overlap (demo)", "email": settings.demo_sender_email},
        "to": [{"email": user_email}],
        "replyTo": {"email": user_email},
        # A line break in a header would let text become a new header, so the subject is kept on one line.
        "subject": " ".join(f"[Demo → {real_recipient}] {subject}".split()),
        "textContent": f"{body}\n\n---\nDemo mode: this email was sent to you, not to the founder. "
        f"In real use it would go to {founder_name} <{real_recipient}>.",
    }
    try:
        response = httpx.post(BREVO_SEND_URL, json=email, headers={"api-key": settings.brevo_api_key}, timeout=30)
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail=f"The email could not be sent ({type(error).__name__}).")
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"The email could not be sent (Brevo said {response.status_code}).")
    return user_email
