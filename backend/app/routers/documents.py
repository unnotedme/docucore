from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .. import schemas
from ..database import get_db
from ..models import (
    AuditLog, Department, DocStatus, Document, DocumentType, DocumentVersion, Role, Student, User, WorkflowAction,
)
from ..security import can_add_version, can_review, can_view, get_current_user, visible_documents
from ..services import audit, storage, workflow
from ..services.routing import classify

router = APIRouter(prefix="/api/documents", tags=["documents"])
dashboard_router = APIRouter(prefix="/api", tags=["dashboard"])


def _get_doc(db: Session, doc_id: int, user: User) -> Document:
    doc = db.get(Document, doc_id)
    # 404 rather than 403, so users cannot probe which document ids exist.
    if doc is None or not can_view(user, doc):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    return doc


def _detail(doc: Document, user: User) -> schemas.DocumentDetail:
    doc.approvals_received = len(workflow.approvals_this_round(doc)) if doc.status == DocStatus.IN_REVIEW else 0
    doc.approvals_required = workflow.required_approvals(doc)
    doc.can_review = can_review(user, doc) and doc.status == DocStatus.IN_REVIEW
    doc.can_add_version = can_add_version(user, doc) and doc.status in (DocStatus.IN_REVIEW, DocStatus.CHANGES_REQUESTED)
    return schemas.DocumentDetail.model_validate(doc)


def _active_type(db: Session, code: str) -> DocumentType:
    doc_type = db.scalar(select(DocumentType).where(DocumentType.code == code, DocumentType.is_active))
    if doc_type is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown document type '{code}'")
    return doc_type


@router.post("", response_model=schemas.DocumentDetail, status_code=status.HTTP_201_CREATED)
def upload_document(
    request: Request,
    file: UploadFile = File(...),
    title: str = Form(..., min_length=1, max_length=200),
    student_id: int | None = Form(None),
    document_type_code: str | None = Form(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Upload a document. Without a type it is classified automatically; either way it is routed."""
    if user.role == Role.STUDENT:
        if user.student_id is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Your account is not linked to a student record")
        if student_id not in (None, user.student_id):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Students may only upload their own documents")
        student_id = user.student_id
    student = db.get(Student, student_id) if student_id is not None else None
    if student_id is not None and student is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found")
    doc_type = _active_type(db, document_type_code) if document_type_code else None

    stored = storage.save_upload(file)
    try:
        if doc_type is not None:
            source, confidence, matched = "manual", None, []
        else:
            result = classify(db, title, stored.filename, stored.text)
            doc_type, confidence, matched = result.document_type, result.confidence, result.matched_keywords
            source = "auto" if doc_type else "none"

        doc = Document(
            title=title.strip(), document_type=doc_type, classification_source=source,
            classification_confidence=confidence, student=student, uploaded_by=user,
            status=DocStatus.SUBMITTED, current_version=1,
        )
        doc.versions.append(
            DocumentVersion(
                version_number=1, filename=stored.filename, content_type=stored.content_type,
                size_bytes=stored.size_bytes, sha256=stored.sha256, storage_key=stored.storage_key,
                uploaded_by=user,
            )
        )
        doc.actions.append(WorkflowAction(actor_id=user.id, action="submitted", to_status=DocStatus.SUBMITTED, version_number=1))
        db.add(doc)
        db.flush()
        audit.record(
            db, user, "document.uploaded", "document", doc.id,
            {"filename": stored.filename, "sha256": stored.sha256, "size": stored.size_bytes,
             "type": doc_type.code if doc_type else None, "classification": source,
             "confidence": confidence, "matched_keywords": matched, "student_id": student_id},
            request,
        )
        workflow.route_for_review(db, doc, request)
        db.commit()
    except BaseException:
        db.rollback()
        storage.discard(stored.storage_key)
        raise
    db.refresh(doc)
    return _detail(doc, user)


@router.get("", response_model=list[schemas.DocumentOut])
def list_documents(
    status_: str | None = Query(None, alias="status"),
    department_id: int | None = None,
    student_id: int | None = None,
    document_type_id: int | None = None,
    awaiting_me: bool = False,
    q: str | None = None,
    limit: int = Query(50, le=200),
    offset: int = 0,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = visible_documents(user, select(Document))
    if status_:
        query = query.where(Document.status == status_)
    if department_id:
        query = query.where(Document.department_id == department_id)
    if student_id:
        query = query.where(Document.student_id == student_id)
    if document_type_id:
        query = query.where(Document.document_type_id == document_type_id)
    if awaiting_me:
        if user.role == Role.STUDENT or (user.role == Role.STAFF and user.department_id is None):
            return []
        query = query.where(Document.status == DocStatus.IN_REVIEW)
        if user.role == Role.STAFF:
            query = query.where(Document.department_id == user.department_id)
    if q:
        like = f"%{q.lower()}%"
        query = query.outerjoin(Student).where(
            or_(func.lower(Document.title).like(like), func.lower(Student.full_name).like(like),
                func.lower(Student.student_number).like(like))
        )
    return db.scalars(query.order_by(Document.updated_at.desc()).limit(limit).offset(offset)).all()


@router.get("/{doc_id}", response_model=schemas.DocumentDetail)
def get_document(doc_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id, user)
    return _detail(doc, user)


@router.get("/{doc_id}/versions/{version_number}/file")
def download_version(
    request: Request, doc_id: int, version_number: int,
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    doc = _get_doc(db, doc_id, user)
    version = next((v for v in doc.versions if v.version_number == version_number), None)
    if version is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Version not found")
    path = storage.path_for(version.storage_key)
    if not path.exists():
        raise HTTPException(status.HTTP_410_GONE, "File is missing from storage")
    audit.record(db, user, "document.downloaded", "document", doc.id, {"version": version_number}, request)
    db.commit()
    return FileResponse(path, media_type=version.content_type, filename=version.filename)


@router.post("/{doc_id}/versions", response_model=schemas.DocumentDetail, status_code=status.HTTP_201_CREATED)
def add_version(
    request: Request, doc_id: int,
    file: UploadFile = File(...), comment: str | None = Form(None, max_length=2000),
    user: User = Depends(get_current_user), db: Session = Depends(get_db),
):
    doc = _get_doc(db, doc_id, user)
    if not can_add_version(user, doc):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You may not add versions to this document")
    if doc.status in (DocStatus.APPROVED, DocStatus.REJECTED):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Document is '{doc.status}' and closed to new versions")
    stored = storage.save_upload(file)
    try:
        doc.current_version += 1
        doc.versions.append(
            DocumentVersion(
                version_number=doc.current_version, filename=stored.filename, content_type=stored.content_type,
                size_bytes=stored.size_bytes, sha256=stored.sha256, storage_key=stored.storage_key,
                comment=comment, uploaded_by=user,
            )
        )
        audit.record(db, user, "document.version_added", "document", doc.id,
                     {"version": doc.current_version, "filename": stored.filename, "sha256": stored.sha256}, request)
        workflow.after_new_version(db, doc, user, comment, request)
        db.commit()
    except BaseException:
        db.rollback()
        storage.discard(stored.storage_key)
        raise
    db.refresh(doc)
    return _detail(doc, user)


def _reviewable(db: Session, doc_id: int, user: User) -> Document:
    doc = _get_doc(db, doc_id, user)
    if not can_review(user, doc):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the assigned department can review this document")
    return doc


@router.post("/{doc_id}/approve", response_model=schemas.DocumentDetail)
def approve(request: Request, doc_id: int, body: schemas.CommentIn,
            user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _reviewable(db, doc_id, user)
    workflow.approve(db, doc, user, body.comment, request)
    db.commit()
    return _detail(doc, user)


@router.post("/{doc_id}/reject", response_model=schemas.DocumentDetail)
def reject(request: Request, doc_id: int, body: schemas.RequiredCommentIn,
           user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _reviewable(db, doc_id, user)
    workflow.reject(db, doc, user, body.comment, request)
    db.commit()
    return _detail(doc, user)


@router.post("/{doc_id}/request-changes", response_model=schemas.DocumentDetail)
def request_changes(request: Request, doc_id: int, body: schemas.RequiredCommentIn,
                    user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _reviewable(db, doc_id, user)
    workflow.request_changes(db, doc, user, body.comment, request)
    db.commit()
    return _detail(doc, user)


@router.post("/{doc_id}/reroute", response_model=schemas.DocumentDetail)
def reroute(request: Request, doc_id: int, body: schemas.RerouteIn,
            user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _reviewable(db, doc_id, user)
    department = db.get(Department, body.department_id)
    if department is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Department not found")
    workflow.reroute(db, doc, user, department, body.comment, request)
    db.commit()
    return _detail(doc, user)


@router.post("/{doc_id}/reclassify", response_model=schemas.DocumentDetail)
def reclassify(request: Request, doc_id: int, body: schemas.ReclassifyIn,
               user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _reviewable(db, doc_id, user)
    workflow.reclassify(db, doc, user, _active_type(db, body.document_type_code), request)
    db.commit()
    return _detail(doc, user)


@router.get("/{doc_id}/audit", response_model=list[schemas.AuditOut])
def document_audit(doc_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _get_doc(db, doc_id, user)
    return db.scalars(
        select(AuditLog).where(AuditLog.entity_type == "document", AuditLog.entity_id == doc.id).order_by(AuditLog.id)
    ).all()


@dashboard_router.get("/dashboard", response_model=schemas.DashboardOut)
def dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    base = visible_documents(user, select(Document.id)).subquery()
    by_status = dict(db.execute(
        select(Document.status, func.count()).where(Document.id.in_(select(base.c.id))).group_by(Document.status)
    ).all())
    by_dept = dict(db.execute(
        select(Department.name, func.count()).join(Document, Document.department_id == Department.id)
        .where(Document.id.in_(select(base.c.id))).group_by(Department.name)
    ).all())
    overdue = db.scalar(
        select(func.count()).select_from(Document).where(
            Document.id.in_(select(base.c.id)), Document.status == DocStatus.IN_REVIEW,
            Document.due_at < datetime.now(timezone.utc),
        )
    )
    awaiting = 0
    if user.role == Role.ADMIN or (user.role == Role.STAFF and user.department_id is not None):
        q = select(func.count()).select_from(Document).where(Document.status == DocStatus.IN_REVIEW)
        if user.role == Role.STAFF:
            q = q.where(Document.department_id == user.department_id)
        awaiting = db.scalar(q)
    return schemas.DashboardOut(by_status=by_status, by_department=by_dept, overdue=overdue or 0, awaiting_me=awaiting or 0)
