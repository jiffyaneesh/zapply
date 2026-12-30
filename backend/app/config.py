from pathlib import Path
import os
import secrets

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]
BACKEND = Path(__file__).resolve().parents[1]
DATA_DIR = BACKEND / "data"
DEFAULT_DB = DATA_DIR / "zapply.db"
SECRET_FILE = DATA_DIR / ".zapply_secret"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(ROOT / ".env", BACKEND / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    groq_api_key: str = ""
    gemini_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    gemini_model: str = "gemini-3.5-flash"
    database_path: Path = DEFAULT_DB
    companies_path: Path = DATA_DIR / "companies.json"
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5180,http://127.0.0.1:5180"
    )
    host: str = "127.0.0.1"
    port: int = 8000
    # Mass-apply guardrails: employers rate-limit and ban bursty applicants.
    max_submits_per_day: int = 25
    batch_max_jobs: int = 25
    batch_delay_s: float = 5.0
    batch_max_consecutive_failures: int = 3
    browser_concurrency: int = 2

    zapply_secret: str = ""
    zapply_public_url: str = "http://localhost:5173"
    zapply_hosted: bool = False
    google_client_id: str = ""
    google_client_secret: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "Zapply <noreply@localhost>"
    smtp_starttls: bool = True
    trust_proxy_hops: int = 0

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        public = self.zapply_public_url.strip().rstrip("/")
        if public and public not in origins:
            origins.append(public)
        return origins

    @property
    def cookie_secure(self) -> bool:
        return self.zapply_public_url.strip().lower().startswith("https://")

    @property
    def session_cookie(self) -> str:
        return "__Host-zapply_session" if self.cookie_secure else "zapply_session"

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id.strip() and self.google_client_secret.strip())

    @property
    def smtp_enabled(self) -> bool:
        return bool(self.smtp_host.strip())

    @property
    def resolved_secret(self) -> str:
        configured = self.zapply_secret.strip()
        if configured:
            return configured
        return _local_secret()


def _local_secret() -> str:
    """Persist a local signing secret. Never commit the file."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if SECRET_FILE.exists():
        value = SECRET_FILE.read_text(encoding="utf-8").strip()
        if value:
            return value
    value = secrets.token_urlsafe(48)
    SECRET_FILE.write_text(value + "\n", encoding="utf-8")
    os.chmod(SECRET_FILE, 0o600)
    return value


def get_settings() -> Settings:
    return Settings()
