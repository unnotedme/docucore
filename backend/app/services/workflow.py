"""Document review workflow.

    (upload) ──► in_review ──approve × N──► approved
                    │  ▲
     request changes│  │new version (re-routed)
                    ▼  │
              changes_requested
    in_review ──reject──► rejected

approved and rejected are final. A document needs as many distinct approvers as its type requires;
every (re)routing starts a new approval round, so approvals given before a reroute or a new version
no longer count.
"""

from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request, status
from sqlalchemy.orm import Session

from ..models import Department, DocStatus, Document, DocumentType, User, WorkflowAction
from . import audit
from .notifications import department_staff, document_owners, notify
from .routing import route

ROUND_START = {"routed", "rerouted"}
DEFAULT_SLA_DAYS = 5


def _conflict(message: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, message)


def _log(doc: Document, actor: User | None, action: str, to_status: str, comment: str | None = None) -> None:
    doc.actions.append(
        WorkflowAction(
            actor_id=actor.id if actor else None,
            action=action,
            from_status=doc.status,
            to_status=to_status,
            department_id=doc.department_id,
            version_number=doc.current_version,
            comment=comment,
        )
    )
    doc.status = to_status


def _type_label(doc: Document) -> str:
    return doc.document_type.name if doc.document_type else "document"


def _require_in_review(doc: Document) -> None:
    if doc.status != DocStatus.IN_REVIEW:
        raise _conflict(f"Document is '{doc.status}', not in review")


def route_for_review(db: Session, doc: Document, request: Request | None, action: str = "routed") -> None:
    """Pick the department for the document and open a new approval round there."""
    decision = route(db, doc.document_type, doc.student, doc.title)
    doc.department_id = decision.department.id
    doc.department = decision.department
    doc.routing_reason = decision.reason
    sla = doc.document_type.sla_days if doc.document_type else DEFAULT_SLA_DAYS
    doc.due_at = datetime.now(timezone.utc) + timedelta(days=sla)
    _log(doc, None, action, DocStatus.IN_REVIEW, decision.reason)
    db.flush()
    audit.record(
        db, None, "document.routed", "document", doc.id,
        {"department": decision.department.code, "reason": decision.reason, "rule_id": decision.rule_id},
        request,
    )
    notify(
        db,
        department_staff(db, doc.department_id),
        f"New {_type_label(doc)} '{doc.title}' routed to {decision.department.name} for review",
        doc,
    )


def approvals_this_round(doc: Document) -> set[int]:
    approvers: set[int] = set()
    for action in reversed(doc.actions):
        if action.action in ROUND_START:
            break
        if action.action == "approved" and action.actor_id is not None:
            approvers.add(action.actor_id)
    return approvers


def required_approvals(doc: Document) -> int:
    return max(1, doc.document_type.required_approvals) if doc.document_type else 1


def approve(db: Session, doc: Document, actor: User, comment: str | None, request: Request) -> None:
    _require_in_review(doc)
    approvers = approvals_this_round(doc)
    if actor.id in approvers:
        raise _conflict("You have already approved this version")
    approvers.add(actor.id)
    needed = required_approvals(doc)
    final = len(approvers) >= needed
    _log(doc, actor, "approved", DocStatus.APPROVED if final else DocStatus.IN_REVIEW, comment)
    audit.record(db, actor, "document.approved", "document", doc.id,
                 {"approvals": len(approvers), "required": needed, "final": final}, request)
    if final:
        notify(db, document_owners(db, doc), f"'{doc.title}' was approved by {doc.department.name}", doc)
    else:
        others = [u for u in department_staff(db, doc.department_id) if u.id not in approvers]
        notify(db, others, f"'{doc.title}' has {len(approvers)} of {needed} approvals and needs yours", doc)


def reject(db: Session, doc: Document, actor: User, comment: str, request: Request) -> None:
    _require_in_review(doc)
    _log(doc, actor, "rejected", DocStatus.REJECTED, comment)
    audit.record(db, actor, "document.rejected", "document", doc.id, {"comment": comment}, request)
    notify(db, document_owners(db, doc), f"'{doc.title}' was rejected: {comment}", doc)


def request_changes(db: Session, doc: Document, actor: User, comment: str, request: Request) -> None:
    _require_in_review(doc)
    _log(doc, actor, "changes_requested", DocStatus.CHANGES_REQUESTED, comment)
    audit.record(db, actor, "document.changes_requested", "document", doc.id, {"comment": comment}, request)
    notify(db, document_owners(db, doc), f"Changes requested on '{doc.title}': {comment}", doc)


def reroute(db: Session, doc: Document, actor: User, department: Department, comment: str | None, request: Request) -> None:
    _require_in_review(doc)
    if department.id == doc.department_id:
        raise _conflict("Document is already in that department")
    old = doc.department.code if doc.department else None
    doc.department_id, doc.department = department.id, department
    doc.routing_reason = f"Manually rerouted by {actor.full_name}"
    _log(doc, actor, "rerouted", DocStatus.IN_REVIEW, comment)
    audit.record(db, actor, "document.rerouted", "document", doc.id, {"from": old, "to": department.code}, request)
    notify(db, department_staff(db, department.id), f"'{doc.title}' was rerouted to {department.name}", doc)


def reclassify(db: Session, doc: Document, actor: User, doc_type: DocumentType, request: Request) -> None:
    _require_in_review(doc)
    old = doc.document_type.code if doc.document_type else None
    doc.document_type_id, doc.document_type = doc_type.id, doc_type
    doc.classification_source, doc.classification_confidence = "manual", None
    _log(doc, actor, "reclassified", DocStatus.IN_REVIEW, f"{old or 'unclassified'} → {doc_type.code}")
    audit.record(db, actor, "document.reclassified", "document", doc.id, {"from": old, "to": doc_type.code}, request)
    route_for_review(db, doc, request)


def after_new_version(db: Session, doc: Document, actor: User, comment: str | None, request: Request) -> None:
    if doc.status in (DocStatus.APPROVED, DocStatus.REJECTED):
        raise _conflict(f"Document is '{doc.status}' and closed to new versions")
    _log(doc, actor, "new_version", doc.status, comment)
    # A changed file invalidates earlier approvals: send it through routing again.
    route_for_review(db, doc, request)
