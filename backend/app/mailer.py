"""Sends email: password reset links and notification emails.

With SMTP settings in .env it sends through that server. Without them it writes the
email to the server log, so the app still works on a laptop with nothing set up.
"""

import logging
import smtplib
from concurrent.futures import ThreadPoolExecutor
from email.message import EmailMessage

from app.config import settings

log = logging.getLogger("uvicorn.error")

# A couple of background workers, so sending mail never makes a request wait.
_workers = ThreadPoolExecutor(max_workers=2, thread_name_prefix="mail")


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


def send_in_background(emails: list[tuple[str, str, str]]) -> None:
    """Send (to, subject, text) emails without making the caller wait.

    With no SMTP server set up they're only written to the log, so do that right away.
    """
    if not settings.smtp_host:
        for email in emails:
            send_email(*email)
        return
    for email in emails:
        _workers.submit(send_email, *email)
