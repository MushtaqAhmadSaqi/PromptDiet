from __future__ import annotations

from typing import Any, Dict, List, Optional, Protocol, runtime_checkable


@runtime_checkable
class AbstractRepository(Protocol):
    """Abstract interface for local SQLite and cloud Supabase storage adapters."""

    def save_template(
        self,
        name: str,
        content: str,
        content_type: str,
        tags: List[str],
        workspace_id: str = "local",
    ) -> Dict[str, Any]:
        """Save a new prompt template and return its stored record."""
        ...

    def update_template(
        self,
        template_id: str,
        name: Optional[str] = None,
        content: Optional[str] = None,
        content_type: Optional[str] = None,
        tags: Optional[List[str]] = None,
        workspace_id: str = "local",
    ) -> Optional[Dict[str, Any]]:
        """Update an existing template by ID and return updated record or None."""
        ...

    def get_template(
        self, template_id: str, workspace_id: str = "local"
    ) -> Optional[Dict[str, Any]]:
        """Fetch a single template by ID."""
        ...

    def list_templates(
        self,
        workspace_id: str = "local",
        search: Optional[str] = None,
        content_type: Optional[str] = None,
        tag: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        """List saved templates for the workspace."""
        ...

    def delete_template(
        self, template_id: str, workspace_id: str = "local"
    ) -> bool:
        """Delete a template by ID, returning True if deleted."""
        ...

    def record_compression_run(
        self,
        content_type: str,
        original_tokens: int,
        compressed_tokens: int,
        token_reduction_pct: float,
        estimated_cost_saved: float,
        processing_time_ms: float,
        stages_applied: List[str],
        cache_violations_count: int = 0,
        template_id: Optional[str] = None,
        workspace_id: str = "local",
        strategy: str = "balanced",
        original_chars: int = 0,
        compressed_chars: int = 0,
    ) -> str:
        """Record an optimization run and return run ID."""
        ...

    def get_cumulative_savings(self, workspace_id: str = "local") -> Dict[str, Any]:
        """Calculate cumulative tokens saved, cost saved, and breakdown analytics."""
        ...

    def clear_analytics(self, workspace_id: str = "local") -> int:
        """Clear recorded compression runs for the workspace and return deleted count."""
        ...

    def close(self) -> None:
        """Release underlying connections or HTTP clients."""
        ...


def get_repository() -> AbstractRepository:
    """Factory creating the appropriate repository adapter based on runtime settings."""
    from config import settings

    if settings.supabase_url and settings.supabase_key:
        from db.supabase_adapter import SupabaseAdapter

        return SupabaseAdapter(
            supabase_url=settings.supabase_url,
            supabase_key=settings.supabase_key,
        )

    from db.sqlite_adapter import SQLiteAdapter

    return SQLiteAdapter(
        db_path=settings.sqlite_path,
        wal_mode=settings.sqlite_wal_mode,
    )
