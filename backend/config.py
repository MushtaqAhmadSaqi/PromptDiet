from __future__ import annotations

from typing import List, Literal, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded from environment variables or .env file."""

    environment: Literal["local", "production", "test"] = "local"
    port: int = 7860
    cors_origins: List[str] = [
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3000",
    ]

    # Database
    sqlite_path: str = "data/promptdiet.db"
    sqlite_wal_mode: bool = True
    supabase_url: Optional[str] = None
    supabase_key: Optional[str] = None
    enable_shared_cloud_templates: bool = False

    # Google Gemini API for Stage 3 declarative rewriter
    gemini_api_key: Optional[str] = None
    gemini_model: str = "gemini-2.5-flash-lite"
    gemini_timeout_seconds: float = 20.0
    gemini_max_retries: int = 2

    # Pipeline tuning & limits
    log_context_lines: int = 3
    cache_prefix_ratio: float = 0.2
    max_payload_bytes: int = 512_000
    max_rewrite_chars: int = 24_000

    # Rate limiting (requests per minute per client IP)
    rate_limit_compress_per_min: int = 120
    rate_limit_rewrite_per_min: int = 15

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
