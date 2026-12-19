"""File storage on local disk. Files are stored under random names; the original name lives in the DB."""

import hashlib
import re
import uuid
from dataclasses import dataclass
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from ..config import settings

_CHUNK = 1024 * 1024


@dataclass
class StoredFile:
    storage_key: str
    filename: str
    content_type: str
    size_bytes: int
    sha256: str
    text: str  # extracted text for classification (plain-text files only)


def safe_filename(name: str) -> str:
    name = Path(name or "upload").name
    name = re.sub(r"[^A-Za-z0-9._ -]", "_", name).strip() or "upload"
    return name[:200]


def save_upload(upload: UploadFile) -> StoredFile:
    filename = safe_filename(upload.filename or "")
    ext = Path(filename).suffix.lower()
    if ext not in settings.allowed_extensions:
        allowed = ", ".join(sorted(settings.allowed_extensions))
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, f"File type '{ext}' not allowed. Allowed: {allowed}")

    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    key = f"{uuid.uuid4().hex}{ext}"
    path = settings.storage_dir / key
    limit = settings.max_upload_mb * 1024 * 1024
    digest, size, head = hashlib.sha256(), 0, b""
    try:
        with path.open("wb") as out:
            while chunk := upload.file.read(_CHUNK):
                size += len(chunk)
                if size > limit:
                    raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"File exceeds {settings.max_upload_mb} MB")
                digest.update(chunk)
                if len(head) < 64_000:
                    head += chunk[: 64_000 - len(head)]
                out.write(chunk)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    if size == 0:
        path.unlink(missing_ok=True)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "File is empty")

    text = head.decode("utf-8", errors="ignore") if ext == ".txt" else ""
    return StoredFile(key, filename, upload.content_type or "application/octet-stream", size, digest.hexdigest(), text)


def path_for(storage_key: str) -> Path:
    path = (settings.storage_dir / storage_key).resolve()
    if path.parent != settings.storage_dir.resolve():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid storage key")
    return path


def discard(storage_key: str) -> None:
    path_for(storage_key).unlink(missing_ok=True)
