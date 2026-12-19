from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import schemas
from ..database import get_db
from ..models import Department, Role, Student, User
from ..security import create_access_token, get_current_user, hash_password, require_roles, verify_password
from ..services import audit

router = APIRouter(prefix="/api", tags=["auth & users"])


@router.post("/auth/token", response_model=schemas.Token)
def login(request: Request, form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(func.lower(User.email) == form.username.lower()))
    if user is None or not user.is_active or not verify_password(form.password, user.password_hash):
        audit.record(db, None, "auth.login_failed", "user", user.id if user else None, {"email": form.username}, request)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    audit.record(db, user, "auth.login", "user", user.id, {}, request)
    db.commit()
    return schemas.Token(access_token=create_access_token(user))


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Record the sign-out. Tokens are stateless JWTs: the client discards its copy, and the token expires on its own."""
    audit.record(db, user, "auth.logout", "user", user.id, {}, request)
    db.commit()


@router.get("/auth/me", response_model=schemas.UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.get("/users", response_model=list[schemas.UserOut])
def list_users(_: User = Depends(require_roles(Role.ADMIN)), db: Session = Depends(get_db)):
    return db.scalars(select(User).order_by(User.full_name)).all()


@router.post("/users", response_model=schemas.UserOut, status_code=status.HTTP_201_CREATED)
def create_user(request: Request, body: schemas.UserIn,
                admin: User = Depends(require_roles(Role.ADMIN)), db: Session = Depends(get_db)):
    if body.role == Role.STAFF and (body.department_id is None or db.get(Department, body.department_id) is None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Staff users need a valid department")
    if body.role == Role.STUDENT and (body.student_id is None or db.get(Student, body.student_id) is None):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Student users need a valid student record")
    user = User(
        email=body.email.lower(), full_name=body.full_name, password_hash=hash_password(body.password),
        role=body.role, department_id=body.department_id if body.role == Role.STAFF else None,
        student_id=body.student_id if body.role == Role.STUDENT else None,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already in use")
    audit.record(db, admin, "user.created", "user", user.id, {"email": user.email, "role": user.role}, request)
    db.commit()
    return user


@router.post("/users/{user_id}/deactivate", response_model=schemas.UserOut)
def deactivate_user(request: Request, user_id: int,
                    admin: User = Depends(require_roles(Role.ADMIN)), db: Session = Depends(get_db)):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    if user.id == admin.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "You cannot deactivate yourself")
    user.is_active = False
    audit.record(db, admin, "user.deactivated", "user", user.id, {"email": user.email}, request)
    db.commit()
    return user
