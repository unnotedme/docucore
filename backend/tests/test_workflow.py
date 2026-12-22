ANA = "ana.torres@student.example.edu"  # Undergraduate, student id 1
BEN = "ben.okafor@student.example.edu"  # Graduate, student id 2
CHEN = "chen.wei@student.example.edu"


def notifications(client, headers):
    return [n["message"] for n in client.get("/api/notifications", headers=headers).json()]


# --- Classification and routing ------------------------------------------------------------


def test_upload_is_classified_and_routed_to_department(client, login, upload):
    r = upload(login(ANA), "Fall 2026 transcript", "official_transcript.pdf")
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["document_type"]["code"] == "TRANSCRIPT"
    assert doc["classification_source"] == "auto"
    assert doc["department"]["code"] == "REG"
    assert doc["status"] == "in_review"
    assert doc["student"]["student_number"] == "S1001"
    assert [a["action"] for a in doc["actions"]] == ["submitted", "routed"]
    assert any("routed to Registrar" in m for m in notifications(client, login("reg1@example.edu")))
    assert notifications(client, login("fin1@example.edu")) == []


def test_routing_rule_overrides_default_department(client, login, upload):
    doc = upload(login(BEN), "Transcript", "transcript.pdf").json()
    assert doc["department"]["code"] == "GRAD"
    assert "routing rule" in doc["routing_reason"]


def test_text_content_drives_classification(client, login, upload):
    doc = upload(login(ANA), "Scan 0042", "scan.txt", b"Free Application for Federal Student Aid (FAFSA)").json()
    assert doc["document_type"]["code"] == "FAFSA"
    assert doc["department"]["code"] == "FIN"


def test_unrecognised_document_goes_to_triage(client, login, upload):
    doc = upload(login(ANA), "Miscellaneous", "notes.pdf").json()
    assert doc["document_type"] is None
    assert doc["classification_source"] == "none"
    assert doc["department"]["code"] == "REG"
    assert "triage" in doc["routing_reason"]


def test_reclassify_reroutes(client, login, upload):
    doc = upload(login(ANA), "Miscellaneous", "notes.pdf").json()
    r = client.post(f"/api/documents/{doc['id']}/reclassify", headers=login("reg1@example.edu"),
                    json={"document_type_code": "VISA"})
    assert r.status_code == 200, r.text
    assert r.json()["department"]["code"] == "INTL"


def test_routing_preview_changes_nothing(client, login):
    r = client.post("/api/routing/preview", headers=login("admin@example.edu"),
                    json={"title": "I-20 form", "filename": "i20.pdf"})
    assert r.status_code == 200
    assert r.json()["department"]["code"] == "INTL"
    assert client.get("/api/documents", headers=login("admin@example.edu")).json() == []


# --- Access permissions --------------------------------------------------------------------


def test_documents_are_only_visible_to_owner_and_assigned_department(client, login, upload):
    doc_id = upload(login(ANA), "Transcript", "transcript.pdf").json()["id"]
    assert client.get(f"/api/documents/{doc_id}", headers=login("reg1@example.edu")).status_code == 200
    assert client.get(f"/api/documents/{doc_id}", headers=login("admin@example.edu")).status_code == 200
    assert client.get(f"/api/documents/{doc_id}", headers=login("fin1@example.edu")).status_code == 404
    assert client.get(f"/api/documents/{doc_id}", headers=login(CHEN)).status_code == 404
    assert client.get("/api/documents", headers=login(CHEN)).json() == []


def test_students_cannot_review_or_upload_for_others(client, login, upload):
    ana = login(ANA)
    doc_id = upload(ana, "Transcript", "transcript.pdf").json()["id"]
    assert client.post(f"/api/documents/{doc_id}/approve", headers=ana, json={}).status_code == 403
    assert upload(ana, "Transcript", "transcript.pdf", student_id="3").status_code == 403


def test_audit_log_is_admin_only(client, login):
    assert client.get("/api/audit", headers=login(ANA)).status_code == 403
    assert client.get("/api/audit", headers=login("reg1@example.edu")).status_code == 403
    assert client.get("/api/audit", headers=login("admin@example.edu")).status_code == 200


def test_rejects_disallowed_file_types(client, login, upload):
    assert upload(login(ANA), "Transcript", "evil.exe", b"MZ").status_code == 415


# --- Approval workflow ---------------------------------------------------------------------


def test_type_requiring_two_approvals(client, login, upload):
    ana, dss1, dss2 = login(ANA), login("dss1@example.edu"), login("dss2@example.edu")
    doc_id = upload(ana, "Accommodation request", "medical_note.pdf").json()["id"]

    r = client.post(f"/api/documents/{doc_id}/approve", headers=dss1, json={"comment": "Looks fine"})
    assert r.json()["status"] == "in_review"
    assert r.json()["approvals_received"] == 1
    assert r.json()["approvals_required"] == 2
    assert client.post(f"/api/documents/{doc_id}/approve", headers=dss1, json={}).status_code == 409
    assert any("1 of 2 approvals" in m for m in notifications(client, dss2))

    r = client.post(f"/api/documents/{doc_id}/approve", headers=dss2, json={})
    assert r.json()["status"] == "approved"
    assert any("was approved" in m for m in notifications(client, ana))


def test_request_changes_then_new_version_starts_new_round(client, login, upload):
    ana, reg1 = login(ANA), login("reg1@example.edu")
    doc_id = upload(ana, "Transcript", "transcript.pdf", b"version one").json()["id"]

    r = client.post(f"/api/documents/{doc_id}/request-changes", headers=reg1, json={"comment": "Page 2 is missing"})
    assert r.json()["status"] == "changes_requested"
    assert any("Page 2 is missing" in m for m in notifications(client, ana))

    r = client.post(f"/api/documents/{doc_id}/versions", headers=ana,
                    files={"file": ("transcript_v2.pdf", b"version two", "application/pdf")},
                    data={"comment": "Added page 2"})
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["status"] == "in_review"
    assert doc["current_version"] == 2
    assert [v["filename"] for v in doc["versions"]] == ["transcript.pdf", "transcript_v2.pdf"]

    first = client.get(f"/api/documents/{doc_id}/versions/1/file", headers=reg1)
    assert first.status_code == 200 and first.content == b"version one"
    assert client.get(f"/api/documents/{doc_id}/versions/2/file", headers=reg1).content == b"version two"


def test_rejection_needs_comment_and_is_final(client, login, upload):
    ana, reg1 = login(ANA), login("reg1@example.edu")
    doc_id = upload(ana, "Transcript", "transcript.pdf").json()["id"]
    assert client.post(f"/api/documents/{doc_id}/reject", headers=reg1, json={}).status_code == 422
    r = client.post(f"/api/documents/{doc_id}/reject", headers=reg1, json={"comment": "Not an official copy"})
    assert r.json()["status"] == "rejected"
    late = client.post(f"/api/documents/{doc_id}/versions", headers=ana,
                       files={"file": ("t.pdf", b"x", "application/pdf")})
    assert late.status_code == 409
    assert client.post(f"/api/documents/{doc_id}/approve", headers=reg1, json={}).status_code == 409


def test_reroute_moves_document_between_departments(client, login, upload):
    reg1, fin1 = login("reg1@example.edu"), login("fin1@example.edu")
    doc_id = upload(login(ANA), "Transcript", "transcript.pdf").json()["id"]
    r = client.post(f"/api/documents/{doc_id}/reroute", headers=reg1, json={"department_id": 2, "comment": "Aid appeal"})
    assert r.status_code == 200
    assert r.json()["department"]["code"] == "FIN"
    assert client.get(f"/api/documents/{doc_id}", headers=fin1).status_code == 200
    assert client.get(f"/api/documents/{doc_id}", headers=reg1).status_code == 404


def test_every_step_is_audited(client, login, upload):
    reg1 = login("reg1@example.edu")
    doc_id = upload(login(ANA), "Transcript", "transcript.pdf").json()["id"]
    client.get(f"/api/documents/{doc_id}/versions/1/file", headers=reg1)
    client.post(f"/api/documents/{doc_id}/approve", headers=reg1, json={})
    actions = [e["action"] for e in client.get(f"/api/documents/{doc_id}/audit", headers=reg1).json()]
    assert actions == ["document.uploaded", "document.routed", "document.downloaded", "document.approved"]


def test_dashboard_counts(client, login, upload):
    upload(login(ANA), "Transcript", "transcript.pdf")
    upload(login(ANA), "FAFSA", "fafsa.pdf")
    d = client.get("/api/dashboard", headers=login("reg1@example.edu")).json()
    assert d["by_status"] == {"in_review": 1}
    assert d["awaiting_me"] == 1


def test_logout_is_audited(client, login):
    reg1 = login("reg1@example.edu")
    assert client.post("/api/auth/logout", headers=reg1).status_code == 204
    assert client.post("/api/auth/logout").status_code == 401
    events = client.get("/api/audit?action=auth.", headers=login("admin@example.edu")).json()
    assert any(e["action"] == "auth.logout" and e["actor_email"] == "reg1@example.edu" for e in events)


def test_timestamps_are_sent_as_utc(client, login, upload):
    # SQLite drops time zones; without the UTCDateTime column type browsers would read these as local time.
    from datetime import datetime, timedelta

    doc = upload(login(ANA), "Fall 2026 transcript", "official_transcript.pdf").json()
    for field in ("created_at", "updated_at", "due_at"):
        assert datetime.fromisoformat(doc[field]).utcoffset() == timedelta(0), field
