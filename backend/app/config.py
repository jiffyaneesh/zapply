from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]
BACKEND = Path(__file__).resolve().parents[1]
DATA_DIR = BACKEND / "data"
DEFAULT_DB = DATA_DIR / "zapply.db"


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
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    host: str = "127.0.0.1"
    port: int = 8000
    # Mass-apply guardrails: employers rate-limit and ban bursty applicants.
    max_submits_per_day: int = 25
    batch_max_jobs: int = 25
    batch_delay_s: float = 5.0
    batch_max_consecutive_failures: int = 3

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


def get_settings() -> Settings:
    return Settings()
