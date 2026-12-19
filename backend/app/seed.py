"""Load demo data: departments, document types, a routing rule, students and users.

    python -m app.seed

Idempotent: does nothing if departments already exist. All demo accounts share DEMO_PASSWORD
(env DOCUCORE_DEMO_PASSWORD, default "docucore-demo"). Never run this against production.
"""

import os

from sqlalchemy import select

from .database import Base, SessionLocal, engine
from .models import Department, DocumentType, Role, RoutingRule, Student, User
from .security import hash_password

DEPARTMENTS = [
    ("REG", "Registrar's Office", "registrar@example.edu"),
    ("FIN", "Financial Aid", "finaid@example.edu"),
    ("ADM", "Admissions", "admissions@example.edu"),
    ("INTL", "International Student Office", "intl@example.edu"),
    ("DSS", "Disability Support Services", "dss@example.edu"),
    ("GRAD", "Graduate School", "grad@example.edu"),
]

# code, name, department, keywords, required approvals, SLA days
DOCUMENT_TYPES = [
    ("TRANSCRIPT", "Transcript", "REG", "transcript,grades,gpa,academic record", 1, 5),
    ("ENROLL_VERIF", "Enrollment Verification", "REG", "enrollment verification,proof of enrollment,enrolment", 1, 3),
    ("FAFSA", "Financial Aid Form", "FIN", "fafsa,financial aid,scholarship,tax return,1040,grant", 1, 7),
    ("ADMISSION_APP", "Admission Application", "ADM", "application,admission,recommendation letter,personal statement", 2, 10),
    ("VISA", "Visa / Immigration Document", "INTL", "visa,i-20,i20,passport,immigration,f-1,sevis", 1, 5),
    ("ACCOMMODATION", "Accommodation Request", "DSS", "accommodation,disability,medical,doctor,diagnosis", 2, 10),
]

# Two reviewers per department (reg1@example.edu, reg2@example.edu, ...), with fictional names.
STAFF_NAMES = {
    "REG": ("Riley Morgan", "Sam Patel"),
    "FIN": ("Jordan Lee", "Priya Shah"),
    "ADM": ("Casey Nguyen", "Diego Ramirez"),
    "INTL": ("Mina Haddad", "Tomás Silva"),
    "DSS": ("Avery Brooks", "Noor Rahman"),
    "GRAD": ("Elena Fischer", "Marcus Bell"),
}

STUDENTS = [
    ("S1001", "Ana Torres", "ana.torres@student.example.edu", "Undergraduate"),
    ("S1002", "Ben Okafor", "ben.okafor@student.example.edu", "Graduate"),
    ("S1003", "Chen Wei", "chen.wei@student.example.edu", "Undergraduate"),
]


def run() -> None:
    Base.metadata.create_all(engine)
    password = hash_password(os.environ.get("DOCUCORE_DEMO_PASSWORD", "docucore-demo"))
    with SessionLocal() as db:
        if db.scalar(select(Department).limit(1)):
            print("Database already has data; skipping seed.")
            return

        depts = {code: Department(code=code, name=name, email=email) for code, name, email in DEPARTMENTS}
        db.add_all(depts.values())
        types = {
            code: DocumentType(code=code, name=name, default_department=depts[dept], keywords=kw,
                               required_approvals=approvals, sla_days=sla)
            for code, name, dept, kw, approvals, sla in DOCUMENT_TYPES
        }
        db.add_all(types.values())
        db.add(RoutingRule(name="Graduate transcripts go to the Graduate School", priority=10,
                           document_type=types["TRANSCRIPT"], student_program="Graduate",
                           target_department=depts["GRAD"]))
        students = [Student(student_number=n, full_name=f, email=e, program=p) for n, f, e, p in STUDENTS]
        db.add_all(students)
        db.flush()

        db.add(User(email="admin@example.edu", full_name="Alex Admin", password_hash=password, role=Role.ADMIN))
        for code, dept in depts.items():
            for i, name in enumerate(STAFF_NAMES.get(code, (f"{dept.name} Reviewer 1", f"{dept.name} Reviewer 2")), start=1):
                db.add(User(email=f"{code.lower()}{i}@example.edu", full_name=name,
                            password_hash=password, role=Role.STAFF, department_id=dept.id))
        for s in students:
            db.add(User(email=s.email, full_name=s.full_name, password_hash=password, role=Role.STUDENT, student_id=s.id))
        db.commit()
        print("Seeded demo data. Log in as admin@example.edu, reg1@example.edu or ana.torres@student.example.edu.")


if __name__ == "__main__":
    run()
