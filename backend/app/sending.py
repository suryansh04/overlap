"""Demo sending. The brief says never to email real founders, so every email goes to the signed-in
user's own inbox. The server decides the recipient; nothing the browser sends can change it."""

import smtplib
from email.message import EmailMessage

from fastapi import HTTPException

from app.config import settings

GMAIL_SMTP_HOST = "smtp.gmail.com"
GMAIL_SMTP_PORT = 465


def send_demo_email(user_email: str, founder_name: str, founder_email: str | None, subject: str, body: str) -> str:
    """Sends the email to the user, labelled with who would get it in real use. Returns the address it went to."""
    if not settings.smtp_user or not settings.smtp_app_password:
        raise HTTPException(status_code=503, detail="The demo sender is not set up yet (SMTP_USER and SMTP_APP_PASSWORD).")

    real_recipient = founder_email or "no email found yet"
    message = EmailMessage()
    message["From"] = f"Overlap (demo) <{settings.smtp_user}>"
    message["To"] = user_email
    message["Reply-To"] = user_email
    # A line break in a header would let text become a new header, so the subject is kept on one line.
    message["Subject"] = " ".join(f"[Demo → {real_recipient}] {subject}".split())
    message.set_content(
        f"{body}\n\n---\nDemo mode: this email was sent to you, not to the founder. "
        f"In real use it would go to {founder_name} <{real_recipient}>."
    )

    try:
        with smtplib.SMTP_SSL(GMAIL_SMTP_HOST, GMAIL_SMTP_PORT, timeout=30) as smtp:
            smtp.login(settings.smtp_user, settings.smtp_app_password)
            smtp.send_message(message)
    except (smtplib.SMTPException, OSError) as error:
        raise HTTPException(status_code=502, detail=f"The email could not be sent ({type(error).__name__}).")
    return user_email
