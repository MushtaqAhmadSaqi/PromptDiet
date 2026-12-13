from __future__ import annotations

from datetime import datetime, timezone
import json
import os
import sqlite3
from typing import Any, Dict, List, Optional
import uuid


class SQLiteAdapter:
    """Local SQLite repository implementing AbstractRepository with safe migrations."""

    def __init__(
        self,
        db_path: str = "data/promptdiet.db",
        wal_mode: bool = True,
    ) -> None:
        if not os.path.isabs(db_path):
            base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            self.db_path = os.path.join(base_dir, db_path)
        else:
            self.db_path = db_path

        self.wal_mode = wal_mode
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        self._init_schema()

    def _get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA busy_timeout = 5000;")
        return conn

    def _table_columns(self, conn: sqlite3.Connection, table: str) -> set[str]:
        rows = conn.execute(f"PRAGMA table_info({table});").fetchall()
        return {row["name"] for row in rows}

    def _init_schema(self) -> None:
        """Create tables/indices and apply idempotent non-destructive column migrations."""
        with self._get_connection() as conn:
            if self.wal_mode:
                try:
                    conn.execute("PRAGMA journal_mode = WAL;")
                except sqlite3.Error:
                    pass

            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS prompt_templates (
                    id              TEXT PRIMARY KEY,
                    workspace_id    TEXT NOT NULL DEFAULT 'local',
                    name            TEXT NOT NULL,
                    content         TEXT NOT NULL,
                    content_type    TEXT NOT NULL CHECK (content_type IN ('log', 'json', 'prompt')),
                    tags            TEXT DEFAULT '[]',
                    created_at      TEXT NOT NULL,
                    updated_at      TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS compression_runs (
                    id                      TEXT PRIMARY KEY,
                    workspace_id            TEXT NOT NULL DEFAULT 'local',
                    template_id             TEXT,
                    content_type            TEXT NOT NULL,
                    strategy                TEXT DEFAULT 'balanced',
                    original_chars          INTEGER DEFAULT 0,
                    compressed_chars        INTEGER DEFAULT 0,
                    original_tokens         INTEGER NOT NULL,
                    compressed_tokens       INTEGER NOT NULL,
                    token_reduction_pct     REAL NOT NULL,
                    estimated_cost_saved    REAL NOT NULL,
                    processing_time_ms      REAL NOT NULL,
                    stages_applied          TEXT NOT NULL,
                    cache_violations_count  INTEGER DEFAULT 0,
                    created_at              TEXT NOT NULL,
                    FOREIGN KEY (template_id) REFERENCES prompt_templates(id) ON DELETE SET NULL
                );
                """
            )

            # Safe migrations for pre-existing databases created before v0.3
            tpl_cols = self._table_columns(conn, "prompt_templates")
            if "workspace_id" not in tpl_cols:
                conn.execute(
                    "ALTER TABLE prompt_templates ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'local';"
                )

            run_cols = self._table_columns(conn, "compression_runs")
            if "workspace_id" not in run_cols:
                conn.execute(
                    "ALTER TABLE compression_runs ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'local';"
                )
            if "strategy" not in run_cols:
                conn.execute(
                    "ALTER TABLE compression_runs ADD COLUMN strategy TEXT DEFAULT 'balanced';"
                )
            if "original_chars" not in run_cols:
                conn.execute(
                    "ALTER TABLE compression_runs ADD COLUMN original_chars INTEGER DEFAULT 0;"
                )
            if "compressed_chars" not in run_cols:
                conn.execute(
                    "ALTER TABLE compression_runs ADD COLUMN compressed_chars INTEGER DEFAULT 0;"
                )

            conn.executescript(
                """
                CREATE INDEX IF NOT EXISTS idx_templates_updated ON prompt_templates(workspace_id, updated_at DESC);
                CREATE INDEX IF NOT EXISTS idx_runs_created ON compression_runs(workspace_id, created_at DESC);
                """
            )
            conn.commit()

    def _row_to_template(self, row: sqlite3.Row) -> Dict[str, Any]:
        try:
            tags = json.loads(row["tags"]) if row["tags"] else []
        except (json.JSONDecodeError, TypeError):
            tags = []
        return {
            "id": row["id"],
            "name": row["name"],
            "content": row["content"],
            "content_type": row["content_type"],
            "tags": tags if isinstance(tags, list) else [],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def save_template(
        self,
        name: str,
        content: str,
        content_type: str,
        tags: List[str],
        workspace_id: str = "local",
    ) -> Dict[str, Any]:
        template_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        tags_json = json.dumps(tags)

        with self._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO prompt_templates (id, workspace_id, name, content, content_type, tags, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (template_id, workspace_id, name, content, content_type, tags_json, now, now),
            )
            conn.commit()

        return {
            "id": template_id,
            "name": name,
            "content": content,
            "content_type": content_type,
            "tags": tags,
            "created_at": now,
            "updated_at": now,
        }

    def update_template(
        self,
        template_id: str,
        name: Optional[str] = None,
        content: Optional[str] = None,
        content_type: Optional[str] = None,
        tags: Optional[List[str]] = None,
        workspace_id: str = "local",
    ) -> Optional[Dict[str, Any]]:
        existing = self.get_template(template_id, workspace_id=workspace_id)
        if not existing:
            return None

        new_name = name if name is not None else existing["name"]
        new_content = content if content is not None else existing["content"]
        new_type = content_type if content_type is not None else existing["content_type"]
        new_tags = tags if tags is not None else existing["tags"]
        now = datetime.now(timezone.utc).isoformat()

        with self._get_connection() as conn:
            conn.execute(
                """
                UPDATE prompt_templates
                SET name = ?, content = ?, content_type = ?, tags = ?, updated_at = ?
                WHERE id = ? AND workspace_id = ?
                """,
                (new_name, new_content, new_type, json.dumps(new_tags), now, template_id, workspace_id),
            )
            conn.commit()

        return {
            "id": template_id,
            "name": new_name,
            "content": new_content,
            "content_type": new_type,
            "tags": new_tags,
            "created_at": existing["created_at"],
            "updated_at": now,
        }

    def get_template(
        self, template_id: str, workspace_id: str = "local"
    ) -> Optional[Dict[str, Any]]:
        with self._get_connection() as conn:
            row = conn.execute(
                """
                SELECT id, name, content, content_type, tags, created_at, updated_at
                FROM prompt_templates
                WHERE id = ? AND workspace_id = ?
                """,
                (template_id, workspace_id),
            ).fetchone()
            return self._row_to_template(row) if row else None

    def list_templates(
        self,
        workspace_id: str = "local",
        search: Optional[str] = None,
        content_type: Optional[str] = None,
        tag: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        clauses = ["workspace_id = ?"]
        params: List[Any] = [workspace_id]

        if content_type and content_type in ("log", "json", "prompt"):
            clauses.append("content_type = ?")
            params.append(content_type)

        if search and search.strip():
            like_val = f"%{search.strip()}%"
            clauses.append("(name LIKE ? OR content LIKE ? OR tags LIKE ?)")
            params.extend([like_val, like_val, like_val])

        where_sql = " AND ".join(clauses)
        safe_limit = max(1, min(limit, 250))
        safe_offset = max(0, offset)

        with self._get_connection() as conn:
            rows = conn.execute(
                f"""
                SELECT id, name, content, content_type, tags, created_at, updated_at
                FROM prompt_templates
                WHERE {where_sql}
                ORDER BY updated_at DESC
                LIMIT ? OFFSET ?
                """,
                (*params, safe_limit, safe_offset),
            ).fetchall()

        results = [self._row_to_template(r) for r in rows]
        if tag and tag.strip():
            target_tag = tag.strip().lower()
            results = [
                r for r in results if any(str(t).lower() == target_tag for t in r["tags"])
            ]
        return results

    def delete_template(
        self, template_id: str, workspace_id: str = "local"
    ) -> bool:
        with self._get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM prompt_templates WHERE id = ? AND workspace_id = ?",
                (template_id, workspace_id),
            )
            conn.commit()
            return cursor.rowcount > 0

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
        run_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        stages_json = json.dumps(stages_applied)

        with self._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO compression_runs (
                    id, workspace_id, template_id, content_type, strategy,
                    original_chars, compressed_chars, original_tokens, compressed_tokens,
                    token_reduction_pct, estimated_cost_saved, processing_time_ms,
                    stages_applied, cache_violations_count, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    workspace_id,
                    template_id,
                    content_type,
                    strategy,
                    original_chars,
                    compressed_chars,
                    original_tokens,
                    compressed_tokens,
                    token_reduction_pct,
                    estimated_cost_saved,
                    processing_time_ms,
                    stages_json,
                    cache_violations_count,
                    now,
                ),
            )
            conn.commit()

        return run_id

    def get_cumulative_savings(self, workspace_id: str = "local") -> Dict[str, Any]:
        with self._get_connection() as conn:
            summary = conn.execute(
                """
                SELECT
                    COUNT(*) as total_runs,
                    COALESCE(SUM(original_tokens), 0) as total_original_tokens,
                    COALESCE(SUM(compressed_tokens), 0) as total_compressed_tokens,
                    COALESCE(SUM(original_tokens - compressed_tokens), 0) as total_tokens_saved,
                    COALESCE(SUM(estimated_cost_saved), 0.0) as total_cost_saved,
                    COALESCE(AVG(token_reduction_pct), 0.0) as avg_reduction_pct,
                    COALESCE(AVG(processing_time_ms), 0.0) as avg_processing_time_ms
                FROM compression_runs
                WHERE workspace_id = ?
                """,
                (workspace_id,),
            ).fetchone()

            mode_rows = conn.execute(
                """
                SELECT
                    content_type,
                    COUNT(*) as runs,
                    COALESCE(SUM(original_tokens - compressed_tokens), 0) as tokens_saved,
                    COALESCE(AVG(token_reduction_pct), 0.0) as avg_reduction_pct
                FROM compression_runs
                WHERE workspace_id = ?
                GROUP BY content_type
                ORDER BY runs DESC
                """,
                (workspace_id,),
            ).fetchall()

            recent_rows = conn.execute(
                """
                SELECT id, content_type, strategy, original_tokens, compressed_tokens,
                       token_reduction_pct, processing_time_ms, created_at
                FROM compression_runs
                WHERE workspace_id = ?
                ORDER BY created_at DESC
                LIMIT 25
                """,
                (workspace_id,),
            ).fetchall()

        by_content_type = [
            {
                "content_type": r["content_type"],
                "runs": r["runs"],
                "tokens_saved": r["tokens_saved"],
                "avg_reduction_pct": round(r["avg_reduction_pct"], 2),
            }
            for r in mode_rows
        ]

        most_used_mode = by_content_type[0]["content_type"] if by_content_type else None

        recent_runs = [
            {
                "id": r["id"],
                "content_type": r["content_type"],
                "strategy": r["strategy"],
                "original_tokens": r["original_tokens"],
                "compressed_tokens": r["compressed_tokens"],
                "token_reduction_pct": round(r["token_reduction_pct"], 2),
                "processing_time_ms": round(r["processing_time_ms"], 2),
                "created_at": r["created_at"],
            }
            for r in reversed(recent_rows)
        ]

        return {
            "total_runs": summary["total_runs"],
            "total_original_tokens": summary["total_original_tokens"],
            "total_compressed_tokens": summary["total_compressed_tokens"],
            "total_tokens_saved": summary["total_tokens_saved"],
            "total_cost_saved_usd": round(summary["total_cost_saved"], 6),
            "avg_reduction_pct": round(summary["avg_reduction_pct"], 2),
            "avg_processing_time_ms": round(summary["avg_processing_time_ms"], 2),
            "most_used_mode": most_used_mode,
            "by_content_type": by_content_type,
            "recent_runs": recent_runs,
        }

    def clear_analytics(self, workspace_id: str = "local") -> int:
        with self._get_connection() as conn:
            cursor = conn.execute(
                "DELETE FROM compression_runs WHERE workspace_id = ?",
                (workspace_id,),
            )
            conn.commit()
            return cursor.rowcount

    def close(self) -> None:
        return None
