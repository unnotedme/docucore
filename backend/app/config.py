from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DOCUCORE_", env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://docucore:docucore@localhost:5432/docucore"
    secret_key: str = "dev-only-secret-change-me-in-production-0123456789"
    access_token_minutes: int = 60 * 8
    # PBKDF2-SHA256 work factor for new password hashes (OWASP 2023 guidance). Only the in-browser demo lowers it.
    password_hash_iterations: int = 390_000
    storage_dir: Path = Path("storage")
    max_upload_mb: int = 20
    allowed_extensions: set[str] = {".pdf", ".png", ".jpg", ".jpeg", ".docx", ".txt"}
    # Department that receives documents no rule or type could route.
    fallback_department_code: str = "REG"
    cors_origins: list[str] = ["http://localhost:5173"]
    # When set, notifications are also e-mailed through this SMTP host.
    smtp_host: str | None = None
    smtp_port: int = 25
    smtp_from: str = "docucore@localhost"


settings = Settings()
