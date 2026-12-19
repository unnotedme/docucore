"""Configuration: departments, document types, routing rules, routing preview and the audit log."""

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import schemas
from ..database import get_db
from ..models import AuditLog, Department, DocumentType, Role, RoutingRule, Student, User
from ..security import get_current_user, require_roles
from ..services import audit
from ..services.routing import classify, route

router = APIRouter(prefix="/api", tags=["configuration"])
admin_only = require_roles(Role.ADMIN)


def _commit_or_conflict(db: Session, message: str) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, message)


def _check_department(db: Session, department_id: int | None) -> None:
    if department_id is not None and db.get(Department, department_id) is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Department {department_id} does not exist")


# --- Departments ---------------------------------------------------------------------------


@router.get("/departments", response_model=list[schemas.DepartmentOut])
def list_departments(_: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(Department).order_by(Department.name)).all()


@router.post("/departments", response_model=schemas.DepartmentOut, status_code=201)
def create_department(request: Request, body: schemas.DepartmentIn,
                      admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    dept = Department(**body.model_dump())
    db.add(dept)
    _commit_or_conflict(db, "Department code already exists")
    audit.record(db, admin, "department.created", "department", dept.id, body.model_dump(mode="json"), request)
    db.commit()
    return dept


# --- Document types ------------------------------------------------------------------------


@router.get("/document-types", response_model=list[schemas.DocumentTypeOut])
def list_types(_: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(DocumentType).order_by(DocumentType.name)).all()


@router.post("/document-types", response_model=schemas.DocumentTypeOut, status_code=201)
def create_type(request: Request, body: schemas.DocumentTypeIn,
                admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    _check_department(db, body.default_department_id)
    doc_type = DocumentType(**body.model_dump())
    db.add(doc_type)
    _commit_or_conflict(db, "Document type code already exists")
    audit.record(db, admin, "document_type.created", "document_type", doc_type.id, body.model_dump(), request)
    db.commit()
    return doc_type


@router.put("/document-types/{type_id}", response_model=schemas.DocumentTypeOut)
def update_type(request: Request, type_id: int, body: schemas.DocumentTypeIn,
                admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    doc_type = db.get(DocumentType, type_id)
    if doc_type is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document type not found")
    _check_department(db, body.default_department_id)
    before = schemas.DocumentTypeOut.model_validate(doc_type).model_dump()
    for key, value in body.model_dump().items():
        setattr(doc_type, key, value)
    audit.record(db, admin, "document_type.updated", "document_type", type_id,
                 {"before": before, "after": body.model_dump()}, request)
    _commit_or_conflict(db, "Document type code already exists")
    return doc_type


# --- Routing rules -------------------------------------------------------------------------


@router.get("/routing-rules", response_model=list[schemas.RoutingRuleOut])
def list_rules(_: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(RoutingRule).order_by(RoutingRule.priority, RoutingRule.id)).all()


@router.post("/routing-rules", response_model=schemas.RoutingRuleOut, status_code=201)
def create_rule(request: Request, body: schemas.RoutingRuleIn,
                admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    _check_department(db, body.target_department_id)
    if body.document_type_id is not None and db.get(DocumentType, body.document_type_id) is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Document type does not exist")
    rule = RoutingRule(**body.model_dump())
    db.add(rule)
    db.flush()
    audit.record(db, admin, "routing_rule.created", "routing_rule", rule.id, body.model_dump(), request)
    db.commit()
    return rule


@router.delete("/routing-rules/{rule_id}", status_code=204)
def delete_rule(request: Request, rule_id: int, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    rule = db.get(RoutingRule, rule_id)
    if rule is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Rule not found")
    audit.record(db, admin, "routing_rule.deleted", "routing_rule", rule_id,
                 schemas.RoutingRuleOut.model_validate(rule).model_dump(), request)
    db.delete(rule)
    db.commit()


@router.post("/routing/preview", response_model=schemas.RoutingPreviewOut)
def preview_routing(body: schemas.RoutingPreviewIn,
                    _: User = Depends(require_roles(Role.ADMIN, Role.STAFF)), db: Session = Depends(get_db)):
    """Dry run: where would a document with this title/filename/type/student go? Changes nothing."""
    student = db.get(Student, body.student_id) if body.student_id else None
    if body.document_type_code:
        doc_type = db.scalar(select(DocumentType).where(DocumentType.code == body.document_type_code))
        if doc_type is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown document type")
        source, confidence, matched = "manual", None, []
    else:
        result = classify(db, body.title, body.filename)
        doc_type, confidence, matched = result.document_type, result.confidence, result.matched_keywords
        source = "auto" if doc_type else "none"
    decision = route(db, doc_type, student, body.title)
    return schemas.RoutingPreviewOut(
        document_type=doc_type, classification_source=source, confidence=confidence, matched_keywords=matched,
        department=decision.department, reason=decision.reason, rule_id=decision.rule_id,
    )


# --- Audit trail ---------------------------------------------------------------------------


@router.get("/audit", response_model=list[schemas.AuditOut])
def audit_log(
    action: str | None = None, entity_type: str | None = None, entity_id: int | None = None,
    actor_id: int | None = None, since: datetime | None = None,
    limit: int = Query(100, le=500), offset: int = 0,
    _: User = Depends(admin_only), db: Session = Depends(get_db),
):
    query = select(AuditLog)
    if action:
        query = query.where(AuditLog.action.startswith(action))
    if entity_type:
        query = query.where(AuditLog.entity_type == entity_type)
    if entity_id is not None:
        query = query.where(AuditLog.entity_id == entity_id)
    if actor_id is not None:
        query = query.where(AuditLog.actor_id == actor_id)
    if since is not None:
        query = query.where(AuditLog.created_at >= since)
    return db.scalars(query.order_by(AuditLog.id.desc()).limit(limit).offset(offset)).all()
