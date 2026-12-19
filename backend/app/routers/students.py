from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import schemas
from ..database import get_db
from ..models import Document, Role, Student, User
from ..security import get_current_user, require_roles, visible_documents
from ..services import audit

router = APIRouter(prefix="/api/students", tags=["students"])
staff_or_admin = require_roles(Role.ADMIN, Role.STAFF)


@router.get("", response_model=list[schemas.StudentOut])
def list_students(q: str | None = None, _: User = Depends(staff_or_admin), db: Session = Depends(get_db)):
    query = select(Student).order_by(Student.full_name)
    if q:
        like = f"%{q.lower()}%"
        query = query.where(or_(func.lower(Student.full_name).like(like), func.lower(Student.student_number).like(like)))
    return db.scalars(query.limit(200)).all()


@router.post("", response_model=schemas.StudentOut, status_code=status.HTTP_201_CREATED)
def create_student(request: Request, body: schemas.StudentIn,
                   user: User = Depends(staff_or_admin), db: Session = Depends(get_db)):
    student = Student(**body.model_dump())
    db.add(student)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Student number already exists")
    audit.record(db, user, "student.created", "student", student.id, body.model_dump(), request)
    db.commit()
    return student


@router.get("/{student_id}", response_model=schemas.StudentOut)
def get_student(student_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == Role.STUDENT and user.student_id != student_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found")
    student = db.get(Student, student_id)
    if student is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Student not found")
    return student


@router.get("/{student_id}/documents", response_model=list[schemas.DocumentOut])
def student_documents(student_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """A student's file: every document associated with them that the caller may see."""
    get_student(student_id, user, db)
    query = visible_documents(user, select(Document).where(Document.student_id == student_id))
    return db.scalars(query.order_by(Document.created_at.desc())).all()
