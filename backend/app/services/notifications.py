"""In-app notifications, optionally mirrored to e-mail when SMTP is configured."""

import logging
import smtplib
from email.message import EmailMessage

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..models import Document, Notification, Role, User

log = logging.getLogger("docucore.notifications")


def _send_email(to: str, subject: str, body: str) -> None:
    if not settings.smtp_host:
        log.info("email (not sent, no SMTP) to=%s subject=%s", to, subject)
        return
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.smtp_from, to, subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
            smtp.send_message(msg)
    except OSError:
        # A mail outage must never block the workflow; the in-app notification still exists.
        log.exception("failed to e-mail %s", to)


def notify(db: Session, users: list[User], message: str, document: Document | None = None) -> None:
    seen: set[int] = set()
    for user in users:
        if user.id in seen or not user.is_active:
            continue
        seen.add(user.id)
        db.add(Notification(user_id=user.id, document_id=document.id if document else None, message=message))
        _send_email(user.email, f"DocuCore: {message[:80]}", message)


def department_staff(db: Session, department_id: int | None) -> list[User]:
    if department_id is None:
        return []
    return list(
        db.scalars(
            select(User).where(User.department_id == department_id, User.role == Role.STAFF, User.is_active)
        )
    )


def document_owners(db: Session, doc: Document) -> list[User]:
    """The uploader and, if different, the student's own account."""
    owners = [doc.uploaded_by]
    if doc.student_id is not None:
        owners += db.scalars(select(User).where(User.student_id == doc.student_id))
    return owners
