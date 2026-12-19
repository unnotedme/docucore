"""Run the real DocuCore FastAPI app inside the browser (Pyodide) for the static GitHub Pages demo.

The frontend's fetch('/api/...') calls are handed to handle() instead of the network. Everything lives
in the tab's memory: a fresh SQLite database seeded with demo data on every page load.
"""

import os

os.environ.setdefault("DOCUCORE_DATABASE_URL", "sqlite:////tmp/docucore.db")
os.environ.setdefault("DOCUCORE_STORAGE_DIR", "/tmp/storage")
os.environ.setdefault("DOCUCORE_SECRET_KEY", "public-browser-demo-key-not-secret-0123456789")
# Every demo password is public anyway; keep sign-in quick in WebAssembly.
os.environ.setdefault("DOCUCORE_PASSWORD_HASH_ITERATIONS", "2000")

import hashlib  # noqa: E402
import hmac  # noqa: E402

if not hasattr(hashlib, "pbkdf2_hmac"):  # Pyodide is built without OpenSSL

    def _pbkdf2_hmac(hash_name, password, salt, iterations, dklen=None):
        prf = hmac.new(password, digestmod=hash_name)
        size = dklen or prf.digest_size
        out, block = b"", 1
        while len(out) < size:
            mac = prf.copy()
            mac.update(salt + block.to_bytes(4, "big"))
            u = acc = mac.digest()
            for _ in range(iterations - 1):
                mac = prf.copy()
                mac.update(u)
                u = mac.digest()
                acc = bytes(a ^ b for a, b in zip(acc, u))
            out += acc
            block += 1
        return out[:size]

    hashlib.pbkdf2_hmac = _pbkdf2_hmac

# Pyodide has no threads. FastAPI/Starlette push sync endpoints, dependencies and file reads to a
# worker thread through anyio; run them inline instead (the browser tab is single-user anyway).
import anyio.to_thread  # noqa: E402


async def _run_inline(func, *args, abandon_on_cancel=False, cancellable=None, limiter=None):
    return func(*args)


anyio.to_thread.run_sync = _run_inline

from app import models  # noqa: E402,F401
from app import seed  # noqa: E402
from app.config import settings  # noqa: E402
from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402

Base.metadata.create_all(engine)
settings.storage_dir.mkdir(parents=True, exist_ok=True)
seed.run()


async def handle(method: str, url: str, headers, body=None):
    """Call the ASGI app once and return (status, headers, body bytes)."""
    if hasattr(headers, "to_py"):
        headers = headers.to_py()
    if hasattr(body, "to_py"):
        body = body.to_py()
    body = bytes(body) if body is not None and type(body).__name__ != "JsNull" else b""
    path, _, query = url.partition("?")
    scope = {
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
        "method": method.upper(), "scheme": "https", "path": path, "raw_path": path.encode(),
        "query_string": query.encode(), "root_path": "",
        "headers": [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in headers],
        "client": ("127.0.0.1", 0), "server": ("demo", 443),
    }
    pending = [{"type": "http.request", "body": body, "more_body": False}]
    status, out_headers, chunks = 500, [], []

    async def receive():
        return pending.pop(0) if pending else {"type": "http.disconnect"}

    async def send(message):
        nonlocal status, out_headers
        if message["type"] == "http.response.start":
            status = message["status"]
            out_headers = [(k.decode("latin-1"), v.decode("latin-1")) for k, v in message.get("headers", [])]
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))

    await app(scope, receive, send)
    return status, out_headers, b"".join(chunks)
