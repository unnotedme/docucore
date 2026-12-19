from fastapi import Request
from sqlalchemy.orm import Session

from ..models import AuditLog, User


def record(
    db: Session,
    actor: User | None,
    action: str,
    entity_type: str,
    entity_id: int | None,
    details: dict | None = None,
    request: Request | None = None,
) -> None:
    """Add an audit entry to the current transaction; it commits with the change it describes."""
    db.add(
        AuditLog(
            actor_id=actor.id if actor else None,
            actor_email=actor.email if actor else "system",
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details=details or {},
            ip_address=request.client.host if request and request.client else None,
        )
    )
