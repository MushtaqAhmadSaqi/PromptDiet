from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone
import json
import logging
from typing import Any, Dict, List, Optional
import uuid

import httpx

logger = logging.getLogger("promptdiet.supabase")


def _validate_uuid(value: str) -> Optional[str]:
    """Validate that an ID is a canonical UUID string to prevent PostgREST filter injection."""
    try:
        return str(uuid.UUID(str(value).strip()))
    except (ValueError, TypeError, AttributeError):
        return None


class SupabaseAdapter:
    """Supabase REST (PostgREST HTTPS) repository implementing AbstractRepository."""

    def __init__(self, supabase_url: str, supabase_key: str) -> None:
        self.base_url = supabase_url.rstrip("/") + "/rest/v1"
        self.headers = {
            "apikey": supabase_key,
            "Authorization": f"Bearer {supabase_key}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        self._client = httpx.Client(timeout=10.0, headers=self.headers)

    @staticmethod
    def _parse_tags(raw_tags: Any) -> List[str]:
        if isinstance(raw_tags, list):
            return [str(t) for t in raw_tags]
        if isinstance(raw_tags, str):
            try:
                parsed = json.loads(raw_tags)
                return [str(t) for t in parsed] if isinstance(parsed, list) else []
            except json.JSONDecodeError:
                return []
        return []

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
        payload = {
            "id": template_id,
            "workspace_id": workspace_id,
            "name": name,
            "content": content,
            "content_type": content_type,
            "tags": json.dumps(tags),
            "created_at": now,
            "updated_at": now,
        }

        resp = self._client.post(f"{self.base_url}/prompt_templates", json=payload)
        resp.raise_for_status()
        data = resp.json()[0]
        data["tags"] = self._parse_tags(data.get("tags"))
        return data

    def update_template(
        self,
        template_id: str,
        name: Optional[str] = None,
        content: Optional[str] = None,
        content_type: Optional[str] = None,
        tags: Optional[List[str]] = None,
        workspace_id: str = "local",
    ) -> Optional[Dict[str, Any]]:
        valid_id = _validate_uuid(template_id)
        if not valid_id:
            return None

        patch_data: Dict[str, Any] = {
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        if name is not None:
            patch_data["name"] = name
        if content is not None:
            patch_data["content"] = content
        if content_type is not None:
            patch_data["content_type"] = content_type
        if tags is not None:
            patch_data["tags"] = json.dumps(tags)

        resp = self._client.patch(
            f"{self.base_url}/prompt_templates",
            params={"id": f"eq.{valid_id}", "workspace_id": f"eq.{workspace_id}"},
            json=patch_data,
        )
        resp.raise_for_status()
        rows = resp.json()
        if not rows:
            return None
        row = rows[0]
        row["tags"] = self._parse_tags(row.get("tags"))
        return row

    def get_template(
        self, template_id: str, workspace_id: str = "local"
    ) -> Optional[Dict[str, Any]]:
        valid_id = _validate_uuid(template_id)
        if not valid_id:
            return None

        resp = self._client.get(
            f"{self.base_url}/prompt_templates",
            params={"id": f"eq.{valid_id}", "workspace_id": f"eq.{workspace_id}"},
        )
        if resp.status_code == 200 and resp.json():
            row = resp.json()[0]
            row["tags"] = self._parse_tags(row.get("tags"))
            return row
        return None

    def list_templates(
        self,
        workspace_id: str = "local",
        search: Optional[str] = None,
        content_type: Optional[str] = None,
        tag: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> List[Dict[str, Any]]:
        params: Dict[str, Any] = {
            "workspace_id": f"eq.{workspace_id}",
            "order": "updated_at.desc",
            "limit": max(1, min(limit, 250)),
            "offset": max(0, offset),
        }
        if content_type and content_type in ("log", "json", "prompt"):
            params["content_type"] = f"eq.{content_type}"

        resp = self._client.get(f"{self.base_url}/prompt_templates", params=params)
        if resp.status_code != 200:
            return []

        rows = resp.json()
        for row in rows:
            row["tags"] = self._parse_tags(row.get("tags"))

        if search and search.strip():
            needle = search.strip().lower()
            rows = [
                r
                for r in rows
                if needle in r["name"].lower()
                or needle in r["content"].lower()
                or any(needle in t.lower() for t in r["tags"])
            ]
        if tag and tag.strip():
            target = tag.strip().lower()
            rows = [r for r in rows if any(t.lower() == target for t in r["tags"])]
        return rows

    def delete_template(
        self, template_id: str, workspace_id: str = "local"
    ) -> bool:
        valid_id = _validate_uuid(template_id)
        if not valid_id:
            return False

        resp = self._client.delete(
            f"{self.base_url}/prompt_templates",
            params={"id": f"eq.{valid_id}", "workspace_id": f"eq.{workspace_id}"},
        )
        if resp.status_code not in (200, 204):
            return False
        try:
            deleted_rows = resp.json()
            return isinstance(deleted_rows, list) and len(deleted_rows) > 0
        except Exception:
            return resp.status_code == 204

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
        payload = {
            "id": run_id,
            "workspace_id": workspace_id,
            "template_id": template_id,
            "content_type": content_type,
            "strategy": strategy,
            "original_chars": original_chars,
            "compressed_chars": compressed_chars,
            "original_tokens": original_tokens,
            "compressed_tokens": compressed_tokens,
            "token_reduction_pct": token_reduction_pct,
            "estimated_cost_saved": estimated_cost_saved,
            "processing_time_ms": processing_time_ms,
            "stages_applied": json.dumps(stages_applied),
            "cache_violations_count": cache_violations_count,
            "created_at": now,
        }

        resp = self._client.post(f"{self.base_url}/compression_runs", json=payload)
        resp.raise_for_status()
        return run_id

    def get_cumulative_savings(self, workspace_id: str = "local") -> Dict[str, Any]:
        resp = self._client.get(
            f"{self.base_url}/compression_runs",
            params={
                "workspace_id": f"eq.{workspace_id}",
                "select": "id,content_type,strategy,original_tokens,compressed_tokens,estimated_cost_saved,token_reduction_pct,processing_time_ms,created_at",
                "order": "created_at.desc",
                "limit": 1000,
            },
        )
        if resp.status_code != 200:
            return {
                "total_runs": 0,
                "total_original_tokens": 0,
                "total_compressed_tokens": 0,
                "total_tokens_saved": 0,
                "total_cost_saved_usd": 0.0,
                "avg_reduction_pct": 0.0,
                "avg_processing_time_ms": 0.0,
                "most_used_mode": None,
                "by_content_type": [],
                "recent_runs": [],
            }

        rows = resp.json()
        total_runs = len(rows)
        total_orig = sum(r.get("original_tokens", 0) for r in rows)
        total_comp = sum(r.get("compressed_tokens", 0) for r in rows)
        total_tokens = total_orig - total_comp
        total_cost = sum(r.get("estimated_cost_saved", 0.0) for r in rows)
        avg_reduction = (
            sum(r.get("token_reduction_pct", 0.0) for r in rows) / total_runs
            if total_runs > 0
            else 0.0
        )
        avg_latency = (
            sum(r.get("processing_time_ms", 0.0) for r in rows) / total_runs
            if total_runs > 0
            else 0.0
        )

        mode_counts = Counter(r.get("content_type", "prompt") for r in rows)
        by_mode = []
        for mode, count in mode_counts.most_common():
            mode_rows = [r for r in rows if r.get("content_type") == mode]
            mode_saved = sum(
                r.get("original_tokens", 0) - r.get("compressed_tokens", 0)
                for r in mode_rows
            )
            mode_avg = sum(r.get("token_reduction_pct", 0.0) for r in mode_rows) / count
            by_mode.append(
                {
                    "content_type": mode,
                    "runs": count,
                    "tokens_saved": mode_saved,
                    "avg_reduction_pct": round(mode_avg, 2),
                }
            )

        return {
            "total_runs": total_runs,
            "total_original_tokens": total_orig,
            "total_compressed_tokens": total_comp,
            "total_tokens_saved": total_tokens,
            "total_cost_saved_usd": round(total_cost, 6),
            "avg_reduction_pct": round(avg_reduction, 2),
            "avg_processing_time_ms": round(avg_latency, 2),
            "most_used_mode": by_mode[0]["content_type"] if by_mode else None,
            "by_content_type": by_mode,
            "recent_runs": list(reversed(rows[:25])),
        }

    def clear_analytics(self, workspace_id: str = "local") -> int:
        resp = self._client.delete(
            f"{self.base_url}/compression_runs",
            params={"workspace_id": f"eq.{workspace_id}"},
        )
        if resp.status_code not in (200, 204):
            return 0
        try:
            rows = resp.json()
            return len(rows) if isinstance(rows, list) else 0
        except Exception:
            return 0

    def close(self) -> None:
        try:
            self._client.close()
        except Exception as exc:
            logger.debug("Error closing Supabase httpx client: %s", type(exc).__name__)
