from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from .models import Role


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class DepartmentIn(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr | None = None


class DepartmentOut(ORM):
    id: int
    code: str
    name: str
    email: str | None


class UserIn(BaseModel):
    email: EmailStr
    full_name: str
    password: str = Field(min_length=8)
    role: Role
    department_id: int | None = None
    student_id: int | None = None


class UserOut(ORM):
    id: int
    email: str
    full_name: str
    role: str
    department_id: int | None
    student_id: int | None
    is_active: bool
    department: DepartmentOut | None = None


class StudentIn(BaseModel):
    student_number: str = Field(min_length=1, max_length=30)
    full_name: str
    email: EmailStr | None = None
    program: str | None = None


class StudentOut(ORM):
    id: int
    student_number: str
    full_name: str
    email: str | None
    program: str | None


class DocumentTypeIn(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    name: str
    default_department_id: int | None = None
    keywords: str = ""
    required_approvals: int = Field(1, ge=1, le=5)
    sla_days: int = Field(5, ge=1, le=365)
    is_active: bool = True


class DocumentTypeOut(ORM):
    id: int
    code: str
    name: str
    default_department_id: int | None
    keywords: str
    required_approvals: int
    sla_days: int
    is_active: bool


class RoutingRuleIn(BaseModel):
    name: str
    priority: int = 100
    document_type_id: int | None = None
    student_program: str | None = None
    title_contains: str | None = None
    target_department_id: int
    is_active: bool = True


class RoutingRuleOut(ORM):
    id: int
    name: str
    priority: int
    document_type_id: int | None
    student_program: str | None
    title_contains: str | None
    target_department_id: int
    is_active: bool


class RoutingPreviewIn(BaseModel):
    title: str
    filename: str = ""
    document_type_code: str | None = None
    student_id: int | None = None


class RoutingPreviewOut(BaseModel):
    document_type: DocumentTypeOut | None
    classification_source: str
    confidence: float | None
    matched_keywords: list[str]
    department: DepartmentOut
    reason: str
    rule_id: int | None


class UserBrief(ORM):
    id: int
    full_name: str
    email: str


class VersionOut(ORM):
    id: int
    version_number: int
    filename: str
    content_type: str
    size_bytes: int
    sha256: str
    comment: str | None
    uploaded_by: UserBrief
    created_at: datetime


class ActionOut(ORM):
    id: int
    action: str
    from_status: str | None
    to_status: str | None
    comment: str | None
    version_number: int | None
    actor: UserBrief | None
    department: DepartmentOut | None
    created_at: datetime


class DocumentOut(ORM):
    id: int
    title: str
    status: str
    current_version: int
    classification_source: str
    classification_confidence: float | None
    routing_reason: str | None
    due_at: datetime | None
    created_at: datetime
    updated_at: datetime
    document_type: DocumentTypeOut | None
    student: StudentOut | None
    department: DepartmentOut | None
    uploaded_by: UserBrief


class DocumentDetail(DocumentOut):
    versions: list[VersionOut]
    actions: list[ActionOut]
    approvals_received: int
    approvals_required: int
    can_review: bool
    can_add_version: bool


class CommentIn(BaseModel):
    comment: str | None = Field(None, max_length=2000)


class RequiredCommentIn(BaseModel):
    comment: str = Field(min_length=3, max_length=2000)


class RerouteIn(BaseModel):
    department_id: int
    comment: str | None = Field(None, max_length=2000)


class ReclassifyIn(BaseModel):
    document_type_code: str


class AuditOut(ORM):
    id: int
    actor_id: int | None
    actor_email: str | None
    action: str
    entity_type: str
    entity_id: int | None
    details: dict
    ip_address: str | None
    created_at: datetime


class NotificationOut(ORM):
    id: int
    document_id: int | None
    message: str
    is_read: bool
    created_at: datetime


class DashboardOut(BaseModel):
    by_status: dict[str, int]
    by_department: dict[str, int]
    overdue: int
    awaiting_me: int
