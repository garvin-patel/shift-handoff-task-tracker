"""Sends email (only the password reset email for now).

With SMTP settings in .env it sends through that server. Without them it writes the
email to the server log, so the app still works on a laptop with nothing set up.
"""

import logging
import smtplib
from email.message import EmailMessage

from app.config import settings

log = logging.getLogger("uvicorn.error")


def send_email(to: str, subject: str, text: str) -> None:
    msg = EmailMessage()
    msg["From"] = settings.mail_from
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(text)

    if not settings.smtp_host:
        log.warning("SMTP_HOST is not set, so this email was not sent:\n%s", msg)
        return
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
            if settings.smtp_starttls:
                smtp.starttls()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password or "")
            smtp.send_message(msg)
    except (OSError, smtplib.SMTPException):
        # Never show mail errors to the person asking: it would reveal whether the account exists.
        log.exception("Could not send email to %s", to)
