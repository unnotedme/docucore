# DocuCore: Document Management System

A document management application for student services, inspired by OnBase. Students and staff upload
documents; DocuCore classifies each one, links it to a student, **routes it automatically to the
administrative department that handles that type**, and runs it through an approval workflow with full
version history, audit trail, role-based access and notifications.

**Stack:** Python 3.13+ · FastAPI · SQLAlchemy 2 · PostgreSQL · React 19 · Vite · WCAG 2.2 AA · light/dark themes

## Features

| Requirement | How it is implemented |
|---|---|
| Upload & classification | Multipart upload with an extension allowlist, size limit and SHA-256 checksum. If no type is given, keyword scoring over the title, filename and text content picks one, and the confidence and matched keywords are stored. Staff can reclassify. |
| Student association | Documents link to a `Student`. Students can only upload for themselves. Each student has a document file page. |
| Approval / rejection workflows | `in_review → approved / rejected / changes_requested`. Each document type sets how many distinct approvers it needs (for example, accommodation requests need 2). Rejecting or requesting changes requires a comment. |
| Version history | Every upload is an immutable `DocumentVersion` (file, size, hash, uploader, note). A new version starts a fresh approval round, so earlier approvals no longer count. You can download any past version. |
| Audit trail | An append-only `audit_logs` table records logins (including failures), uploads, downloads, every workflow decision and every configuration change, with actor and IP. Each entry is written in the same transaction as the change it describes. |
| Access permissions | JWT auth with three roles. **Admin**: everything. **Staff**: only documents routed to their department. **Student**: only their own documents. Documents you may not see return 404, so their ids cannot be probed. |
| Automated notifications | In-app notifications for routing, approvals in progress, approval, rejection and change requests, mirrored to e-mail when `DOCUCORE_SMTP_HOST` is set. |

### The routing workflow (the "interesting challenge")

`backend/app/services/routing.py`:

1. **Classify.** Use the type the uploader chose, or detect one from keywords (`TRANSCRIPT`, `FAFSA`, `VISA`…).
2. **Route.** Check the configurable **routing rules** in priority order. A rule can match on document type,
   student program and/or title text. Example: *a transcript from a Graduate student goes to the Graduate
   School, not the Registrar*.
3. If no rule matches, use the type's **default department**.
4. If the document is unclassified, send it to the **triage department** (Registrar). A reviewer there
   reclassifies it, which routes it again automatically.
5. Set an **SLA due date** from the type, open an approval round, and notify that department's staff.

Admins manage rules on the **Routing** page. Reviewers can dry-run the router there or see a live
preview while uploading (`POST /api/routing/preview`).

## Accessibility and theming

The UI targets **WCAG 2.2 Level AA**.

- **Color contrast:** every theme token pair is checked: text at 4.5:1 or more, and focus rings and form-control borders at 3:1 or more, in both themes. Status is never shown by color alone. Badges, the stepper and overdue dates all carry text and an icon.
- **Light, dark and system themes:** choose in **Settings → Appearance** using three preview cards (a native radio group). "Match system" follows `prefers-color-scheme`. The choice is saved per browser and applied before first paint, so there's no white flash. Forced-colors (Windows High Contrast) and `prefers-reduced-motion` are respected.
- **Hamburger menu:** below 900px the sidebar becomes a slide-in drawer. It opens as a modal dialog with focus moved inside and trapped there, the page behind made inert, and Escape or the backdrop closing it and returning focus to the menu button. On wider screens the same button collapses the sidebar to icons, and that choice is remembered.
- **Sign-in and sign-out:** `/login` shows an error that takes focus when the credentials are wrong, a show/hide password toggle, a notice when a session has expired, and returns you to the page you asked for. `/logout` calls `POST /api/auth/logout`, which records `auth.logout` in the audit trail, clears the session and confirms with a "Sign in again" link.
- **Keyboard:** a skip link, a visible focus ring on every control, and a notifications popover that closes with Escape and returns focus to its button. History tabs follow the WAI-ARIA tabs pattern (arrow keys, Home and End). Wide tables sit in focusable, labelled scroll regions.
- **Screen readers:** landmarks (`nav`, `main`, labelled sections), one `h1` per page, and a page title that changes on every route. Focus moves to the new page heading after navigation. A polite live region announces results such as approvals, uploads, search counts and new notifications. Errors use `role="alert"`. Every field has a real `<label>`, with hints and errors linked through `aria-describedby`.
- **Forms:** required fields are marked and enforced. Rejecting without a comment moves focus to the comment box and explains what's missing. Inputs carry the right `autocomplete` values.
- **Responsive:** the layout works down to 320px without horizontal scrolling, and touch targets are at least 32px.

**Automated check:** with the dev server running, `axe-core` (a dev dependency) audits each page.
The current result is 0 violations on 22 page, theme and role combinations against the
wcag2a/aa, wcag21a/aa, wcag22aa and best-practice rules. A manual screen-reader pass (VoiceOver or NVDA) is still recommended before release.

## Running it

### With Docker (PostgreSQL included)

```bash
docker compose up --build
```

Open http://localhost:8080. The API docs are at http://localhost:8000/docs.

### Locally

Backend (uses PostgreSQL at `localhost:5432/docucore` by default; set `DOCUCORE_DATABASE_URL` to change it):

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m app.seed
.venv/bin/uvicorn app.main:app --reload
```

For a quick try without PostgreSQL, prefix both commands with `DOCUCORE_DATABASE_URL=sqlite:///./dev.db`.

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Then open http://localhost:5173.

### Demo accounts

All accounts use the password `docucore-demo` (change it with `DOCUCORE_DEMO_PASSWORD` before seeding).

| Email | Role |
|---|---|
| `admin@example.edu` | Admin |
| `reg1@`, `reg2@`, `fin1@`, `adm1@`, `intl1@`, `dss1@`, `dss2@`, `grad1@` … `example.edu` | Staff, one pair per department |
| `ana.torres@student.example.edu` | Student (Undergraduate) |
| `ben.okafor@student.example.edu` | Student (Graduate) |

## Tests

```bash
cd backend && .venv/bin/pytest
```

16 tests cover classification, rule-based routing, triage, multi-approver workflows, request changes then
resubmit, version downloads, rerouting, permission isolation, file-type rejection and the audit trail. By
default they run on SQLite. Set `DOCUCORE_TEST_DATABASE_URL=postgresql+psycopg://…` to run them against
PostgreSQL.

## Project layout

```
backend/app/
  models.py            schema: departments, users, students, document types, routing rules,
                       documents, versions, workflow actions, audit logs, notifications
  security.py          password hashing, JWT, role and document-level permission checks
  services/routing.py  classification + routing engine
  services/workflow.py approval state machine
  services/audit.py, notifications.py, storage.py
  routers/             REST endpoints
  seed.py              demo data
frontend/src/pages/    Dashboard, Documents, DocumentDetail, Upload, Students, Routing, Audit
```

## Production checklist / next steps

- Set a long random `DOCUCORE_SECRET_KEY` and use real passwords. Put the app behind HTTPS.
- Replace `create_all` with **Alembic** migrations.
- Move file storage to S3 or Azure Blob, and add virus scanning on upload.
- Extract text from PDFs and images (pdfminer / OCR) so classification also sees their content.
- Run notifications and SLA-overdue reminders in a background worker (Celery/RQ or a scheduler).
- Add retention policies, and revoke database UPDATE/DELETE rights on `audit_logs` so it is tamper-proof.
