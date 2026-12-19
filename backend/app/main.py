import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models  # noqa: F401  (registers tables)
from .config import settings
from .database import Base, engine
from .routers import admin, auth, documents, notifications, students

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Simple bootstrap; use Alembic migrations once the schema starts changing in production.
    Base.metadata.create_all(engine)
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    yield


app = FastAPI(
    title="DocuCore",
    description="Document management with automatic classification, departmental routing and approval workflows.",
    version="0.1.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["*"], allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

for module in (auth, documents, students, admin, notifications):
    app.include_router(module.router)
app.include_router(documents.dashboard_router)


@app.get("/api/health", tags=["system"])
def health():
    return {"status": "ok"}
