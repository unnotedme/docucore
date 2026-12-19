"""Automatic classification and department routing.

Classification: when the uploader gives no type, score each active document type by how many of
its keywords appear in the title, filename and (for text files) the content. The best score wins.

Routing, in order:
  1. Active routing rules, lowest priority first. Every condition a rule sets must match.
  2. The document type's default department.
  3. The fallback (triage) department from settings.
"""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..models import Department, DocumentType, RoutingRule, Student

MIN_CONFIDENCE = 0.34


@dataclass
class Classification:
    document_type: DocumentType | None
    confidence: float
    matched_keywords: list[str]


@dataclass
class RoutingDecision:
    department: Department
    reason: str
    rule_id: int | None = None


def _keywords(dt: DocumentType) -> list[str]:
    return [k.strip().lower() for k in dt.keywords.split(",") if k.strip()]


def classify(db: Session, title: str, filename: str, text: str = "") -> Classification:
    haystack = f"{title} {filename.replace('_', ' ').replace('-', ' ')} {text[:20_000]}".lower()
    best = Classification(None, 0.0, [])
    for dt in db.scalars(select(DocumentType).where(DocumentType.is_active)):
        keywords = _keywords(dt)
        if not keywords:
            continue
        matched = [k for k in keywords if k in haystack]
        # Two matching keywords already make a confident match, however long the list.
        confidence = min(1.0, len(matched) / min(len(keywords), 2))
        if confidence > best.confidence:
            best = Classification(dt, round(confidence, 2), matched)
    if best.confidence < MIN_CONFIDENCE:
        return Classification(None, best.confidence, best.matched_keywords)
    return best


def _rule_matches(rule: RoutingRule, doc_type: DocumentType | None, student: Student | None, title: str) -> bool:
    if rule.document_type_id is not None and (doc_type is None or doc_type.id != rule.document_type_id):
        return False
    if rule.student_program is not None:
        if student is None or (student.program or "").lower() != rule.student_program.lower():
            return False
    if rule.title_contains is not None and rule.title_contains.lower() not in title.lower():
        return False
    return True


def route(db: Session, doc_type: DocumentType | None, student: Student | None, title: str) -> RoutingDecision:
    rules = db.scalars(
        select(RoutingRule).where(RoutingRule.is_active).order_by(RoutingRule.priority, RoutingRule.id)
    )
    for rule in rules:
        if _rule_matches(rule, doc_type, student, title):
            return RoutingDecision(rule.target_department, f"Matched routing rule '{rule.name}'", rule.id)

    if doc_type is not None and doc_type.default_department is not None:
        return RoutingDecision(doc_type.default_department, f"Default department for type '{doc_type.name}'")

    fallback = db.scalar(select(Department).where(Department.code == settings.fallback_department_code))
    if fallback is None:
        raise RuntimeError(f"Fallback department '{settings.fallback_department_code}' does not exist")
    reason = "Unclassified document sent to triage" if doc_type is None else "Type has no default department"
    return RoutingDecision(fallback, reason)
