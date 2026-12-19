"""Password hashing, JWT tokens and role-based permission checks."""

import base64
import hashlib
import hmac
import os
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import Select, or_
from sqlalchemy.orm import Session

from .config import settings
from .database import get_db
from .models import Document, Role, User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token")


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    iterations = settings.password_hash_iterations
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, iterations)
    return f"pbkdf2_sha256${iterations}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iterations, salt_b64, digest_b64 = stored.split("$")
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), base64.b64decode(salt_b64), int(iterations))
        return hmac.compare_digest(digest, base64.b64decode(digest_b64))
    except ValueError:
        return False


def create_access_token(user: User) -> str:
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_minutes),
    }
    return jwt.encode(payload, settings.secret_key, algorithm="HS256")


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    unauthorized = HTTPException(
        status.HTTP_401_UNAUTHORIZED, "Invalid or expired token", headers={"WWW-Authenticate": "Bearer"}
    )
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise unauthorized
    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active:
        raise unauthorized
    return user


def require_roles(*roles: Role):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
        return user

    return checker


# --- Document-level access rules -------------------------------------------------------------


def can_view(user: User, doc: Document) -> bool:
    if user.role == Role.ADMIN or doc.uploaded_by_id == user.id:
        return True
    if user.role == Role.STAFF:
        return doc.department_id is not None and doc.department_id == user.department_id
    if user.role == Role.STUDENT:
        return doc.student_id is not None and doc.student_id == user.student_id
    return False


def can_review(user: User, doc: Document) -> bool:
    """Approve, reject, request changes, reroute or reclassify."""
    if user.role == Role.ADMIN:
        return True
    return user.role == Role.STAFF and doc.department_id is not None and doc.department_id == user.department_id


def can_add_version(user: User, doc: Document) -> bool:
    if user.role == Role.ADMIN or doc.uploaded_by_id == user.id:
        return True
    return user.role == Role.STUDENT and doc.student_id is not None and doc.student_id == user.student_id


def visible_documents(user: User, query: Select) -> Select:
    """Restrict a Document query to what the user may see."""
    if user.role == Role.ADMIN:
        return query
    # Guard against `column == None`, which SQLAlchemy would turn into `IS NULL` and leak unassigned documents.
    if user.role == Role.STAFF and user.department_id is not None:
        return query.where(or_(Document.department_id == user.department_id, Document.uploaded_by_id == user.id))
    if user.role == Role.STUDENT and user.student_id is not None:
        return query.where(or_(Document.student_id == user.student_id, Document.uploaded_by_id == user.id))
    return query.where(Document.uploaded_by_id == user.id)
