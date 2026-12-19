import os
import tempfile
from pathlib import Path

import pytest

_tmp = Path(tempfile.mkdtemp(prefix="docucore-test-"))
# Tests run on SQLite by default; set DOCUCORE_TEST_DATABASE_URL to run them on PostgreSQL.
os.environ["DOCUCORE_DATABASE_URL"] = os.environ.get("DOCUCORE_TEST_DATABASE_URL", f"sqlite:///{_tmp / 'test.db'}")
os.environ["DOCUCORE_STORAGE_DIR"] = str(_tmp / "storage")
os.environ["DOCUCORE_DEMO_PASSWORD"] = "test-password"

from fastapi.testclient import TestClient  # noqa: E402

from app import seed  # noqa: E402
from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402

PASSWORD = "test-password"


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine)
    seed.run()
    yield


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def login(client):
    def _login(email: str) -> dict:
        r = client.post("/api/auth/token", data={"username": email, "password": PASSWORD})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    return _login


@pytest.fixture
def upload(client):
    def _upload(headers, title, filename="file.pdf", content=b"%PDF-1.4 demo", **form):
        files = {"file": (filename, content, "application/pdf")}
        return client.post("/api/documents", headers=headers, data={"title": title, **form}, files=files)

    return _upload
