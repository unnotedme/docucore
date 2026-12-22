# DocuCore: Document Management System

A document management application for student services, inspired by OnBase. Students and staff upload
documents; DocuCore classifies each one, links it to a student, **routes it automatically to the
administrative department that handles that type**, and runs it through an approval workflow with full
version history, audit trail, role-based access and notifications.

**Live demo:** https://unnotedme.github.io/docucore/ runs entirely in your browser. Pick a demo account on the
sign-in page. Data resets when you reload. See [Live demo and deployment](#live-demo-and-deployment).

**Stack:** Python 3.13+ · FastAPI · SQLAlchemy 2 · PostgreSQL · React 19 · Vite · WCAG 2.2 AA · light/dark themes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.png">
  <img src="docs/screenshots/dashboard.png" alt="DocuCore dashboard for a Registrar's Office reviewer: counts of documents awaiting review, overdue, changes requested, approved and rejected, above a review queue of three documents with their student, department, status and due date.">
</picture>

More in [Screenshots](#screenshots).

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
| `admin@example.edu` | Admin (Alex Admin) |
| `reg1@`, `reg2@`, `fin1@`, `adm1@`, `intl1@`, `dss1@`, `dss2@`, `grad1@` … `example.edu` | Staff, one pair per department (for example, `reg1@` is Riley Morgan in the Registrar's Office) |
| `ana.torres@student.example.edu` | Student (Undergraduate) |
| `ben.okafor@student.example.edu` | Student (Graduate) |

## Tests

```bash
cd backend && .venv/bin/pytest
```

18 tests cover classification, rule-based routing, triage, multi-approver workflows, request changes then
resubmit, version downloads, rerouting, permission isolation, file-type rejection, UTC timestamps and the audit trail. By
default they run on SQLite. Set `DOCUCORE_TEST_DATABASE_URL=postgresql+psycopg://…` to run them against
PostgreSQL.

## Screenshots

Sample data, captured with `npm run screenshots` (see [Updating the screenshots](#updating-the-screenshots)).

### A document's journey
<img src="docs/screenshots/document-detail.png" alt="Detail page for a Form I-20 renewal: a four-step progress bar at In review, details showing it was classified automatically as a visa document and routed to the International Student Office, a review panel with Approve, Request changes and Reject buttons, a version table with two versions and checksums, and a workflow history listing submission, routing, a change request about a missing signature page, and the new signed version.">

The visa form was detected automatically and sent to the International Student Office. The reviewer asked
for the missing signature page, and the signed copy came back as version 2, which started a new review.

<table>
  <tr>
    <td width="50%"><b>All documents</b><br><img src="docs/screenshots/documents.png" alt="Documents list with search and status and department filters, showing documents across Registrar's Office, Admissions, Disability Support Services, International Student Office and Financial Aid with In review, Approved and Rejected badges."></td>
    <td width="50%"><b>Upload</b><br><img src="docs/screenshots/upload.png" alt="Upload page for a student: file picker, title field and a document type menu set to Detect automatically, with an explanation of how documents are detected, routed and reviewed."></td>
  </tr>
  <tr>
    <td><b>Routing rules and dry run</b> (dark theme)<br><img src="docs/screenshots/routing.png" alt="Routing page in dark theme. A dry run of an official transcript for a graduate student shows it would go to the Graduate School because of the rule Graduate transcripts go to the Graduate School, which is listed below with priority 10."></td>
    <td><b>Audit trail</b><br><img src="docs/screenshots/audit.png" alt="Audit trail with sign-ins, a document rejection with the reviewer's comment, and an automatic routing event, each with time, actor, event name, details and IP address."></td>
  </tr>
  <tr>
    <td><b>Settings: light, dark or match system</b><br><img src="docs/screenshots/settings.png" alt="Settings page in dark theme with three theme cards, Light, Dark (selected) and Match system, each with a small preview, and the student's account details below."></td>
    <td><b>Sign in</b><br><img src="docs/screenshots/login.png" alt="Sign-in page: a blue gradient panel with the tagline Every student document, in the right hands, and a sign-in form with email, password, a Show password button and a Sign in button."></td>
  </tr>
</table>

<p><b>On a phone</b>, the sidebar becomes a menu that slides in from the left:</p>
<img src="docs/screenshots/mobile-menu.png" width="280" alt="Phone-sized view with the navigation menu open over the documents page, showing Dashboard, Documents, Upload, Students, Routing and Settings links, the signed-in reviewer, and Sign out.">

### Updating the screenshots

After a UI change, regenerate them from a fresh database so the sample data is the same:

```bash
rm -f backend/dev.db && (cd backend && DOCUCORE_DATABASE_URL=sqlite:///./dev.db .venv/bin/python -m app.seed \
  && DOCUCORE_DATABASE_URL=sqlite:///./dev.db .venv/bin/uvicorn app.main:app --port 8000) &
(cd frontend && npm run dev) &
cd frontend && npm run screenshots   # writes docs/screenshots/*.png
```

The script adds sample documents through the API, then drives Google Chrome headless with a throwaway
profile. Set `CHROME=/path/to/chrome` if it isn't in the standard macOS location, or `WEB=`/`API=` if the
servers use other ports.

## Live demo and deployment

GitHub Pages can only serve static files, so the demo runs the **real FastAPI backend inside the visitor's
browser** with [Pyodide](https://pyodide.org) (Python compiled to WebAssembly):

- A Web Worker ([`frontend/src/demo/worker.js`](frontend/src/demo/worker.js)) loads Pyodide, unpacks
  `backend/app`, and runs [`frontend/demo/bridge.py`](frontend/demo/bridge.py). That script creates an
  in-memory SQLite database, seeds the demo data, and serves requests by calling the ASGI app directly.
- [`frontend/src/demo/backend.js`](frontend/src/demo/backend.js) routes the frontend's `fetch('/api/…')`
  calls to that worker. Nothing is sent to a server.
- The same code paths run as in production (classification, routing rules, workflows, audit), so **every
  backend feature you add shows up in the demo automatically**.

Demo limitations: the first visit downloads Python and its libraries (several MB, cached afterwards), data resets on every reload,
e-mail is never sent, and demo passwords are public. Pyodide ships its own builds of FastAPI, SQLAlchemy and
pydantic, which can be a little older than `requirements.txt`. The CI smoke test catches incompatibilities.

### How a change gets deployed

[`.github/workflows/ci-deploy.yml`](.github/workflows/ci-deploy.yml) runs on every push and pull request:

1. Backend tests on SQLite **and** PostgreSQL.
2. Frontend production build.
3. `npm run demo:smoke`: boots the backend under Pyodide in Node and checks sign-in, upload,
   classification, routing and download.
4. On `main` only, if all of that passes: builds the demo (`npm run build:demo`) and deploys it to Pages.

### Adding a new feature

```bash
git switch -c feature/my-idea         # work on a branch
# ...code, then run the checks locally:
(cd backend && .venv/bin/pytest)
(cd frontend && npm run build && npm run demo:smoke)
git push -u origin feature/my-idea    # open a pull request; CI runs on it
```

Merge the pull request and the live demo updates a minute or two later. If the feature adds a Python
dependency, also add it to [`frontend/demo/packages.json`](frontend/demo/packages.json): `pypi` for
pure-Python packages, `pyodide` for compiled ones that Pyodide prebuilds. Compiled packages Pyodide doesn't
provide can't run in the demo.

To preview the Pages build locally:

```bash
cd frontend && VITE_BASE=/docucore/ npm run build:demo && VITE_BASE=/docucore/ npx vite preview
```

Then open http://localhost:4173/docucore/.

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
frontend/src/pages/    Dashboard, Documents, DocumentDetail, Upload, Students, Routing, Audit,
                       Settings, Login, Logout
frontend/src/demo/     in-browser backend for the GitHub Pages demo (worker + fetch bridge)
frontend/demo/         bridge.py, Pyodide package list, bundle script, smoke test
.github/workflows/     CI and Pages deployment
```

## Production checklist / next steps

- Set a long random `DOCUCORE_SECRET_KEY` and use real passwords. Put the app behind HTTPS.
- Replace `create_all` with **Alembic** migrations.
- Move file storage to S3 or Azure Blob, and add virus scanning on upload.
- Extract text from PDFs and images (pdfminer / OCR) so classification also sees their content.
- Run notifications and SLA-overdue reminders in a background worker (Celery/RQ or a scheduler).
- Add retention policies, and revoke database UPDATE/DELETE rights on `audit_logs` so it is tamper-proof.
