"""Comprehensive regression tests for PromptDiet v0.3 upgrades."""

from __future__ import annotations

import json
import os
import sqlite3
import tempfile
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from starlette.testclient import TestClient

from db.sqlite_adapter import SQLiteAdapter
from db.supabase_adapter import SupabaseAdapter
from engine import execute_compression_pipeline
from engine.cache_aligner import audit_cache_prefix, preview_cache_relocation
from engine.json_crusher import crush_json
from engine.log_deduplicator import deduplicate_log, is_error_line
from engine.prompt_rewriter import _deterministic_offline_rewrite, rewrite_prompt
from main import app
from middleware import SlidingWindowRateLimiter

client = TestClient(app)


# ── Stage 1: Log Deduplicator Regressions ──────────────────────

def test_log_dedup_restores_k_context_lines_before_error():
    lines = [
        f"2026-12-13 10:00:{i:02d} INFO Worker processing batch" for i in range(10)
    ]
    lines.append("2026-12-13 10:00:10 ERROR Database connection lost")
    res = deduplicate_log("\r\n".join(lines), context_lines=2)
    assert "ERROR Database connection lost" in res.text
    # Last 2 suppressed context lines (08 and 09) should appear before the error
    assert "10:00:08 INFO Worker processing batch" in res.text
    assert "10:00:09 INFO Worker processing batch" in res.text
    assert "[previous line repeated 7 times]" in res.text


def test_log_dedup_preserves_multiline_stack_trace_and_unicode():
    log = "\n".join([
        "2026-12-13 10:00:01 INFO Compiling ✓ module",
        "2026-12-13 10:00:02 INFO Compiling ✓ module",
        "2026-12-13 10:00:03 INFO Compiling ✓ module",
        "2026-12-13 10:00:04 ERROR Unhandled failure in parser 🚀",
        "    at parseToken (/app/src/parser.ts:42:11)",
        "    at parseToken (/app/src/parser.ts:42:11)",
        "    at runPipeline (/app/src/index.ts:12:5)",
    ])
    res = deduplicate_log(log, context_lines=1)
    assert "🚀" in res.text
    assert res.text.count("at parseToken") == 2
    assert "at runPipeline" in res.text


def test_log_dedup_ignores_zero_error_summaries():
    assert is_error_line("Lint finished with 0 errors and 0 warnings") is False
    assert is_error_line("Test summary: failed: 0, passed: 42") is False
    assert is_error_line("ERROR: failed to bind port 8080") is True
    assert is_error_line("Process exited with code 2") is True


def test_log_dedup_large_input_performance():
    lines = [f"2026-12-13 10:00:00 INFO [0x{i:04x}] Heartbeat ok" for i in range(5000)]
    lines.append("2026-12-13 10:05:00 FATAL Out of memory")
    res = deduplicate_log("\n".join(lines), context_lines=3)
    assert res.original_lines == 5001
    assert res.compressed_lines < 10
    assert "FATAL Out of memory" in res.text


# ── Stage 2: JSON & MCP Strategy Correctness ───────────────────

def test_json_safe_strategy_is_lossless_and_executable(sample_mcp_json: str):
    res = crush_json(sample_mcp_json, strategy="safe")
    assert res.is_valid is True
    assert res.is_lossy is False
    assert res.is_executable_schema is True
    assert res.warnings == []

    parsed = json.loads(res.text)
    assert parsed["$schema"] == "http://json-schema.org/draft-07/schema#"
    assert parsed["x-internal-ref"] == "mcp-core-v2"
    assert len(parsed["tools"]) == 3
    assert "examples" in parsed["tools"][0]
    assert "__repeated" not in res.text


def test_json_balanced_vs_aggressive_strategies(sample_mcp_json: str):
    bal = crush_json(sample_mcp_json, strategy="balanced")
    assert bal.is_lossy is True
    assert bal.is_executable_schema is True
    bal_parsed = json.loads(bal.text)
    assert "$schema" not in bal_parsed
    assert len(bal_parsed["tools"]) == 3

    agg = crush_json(sample_mcp_json, strategy="aggressive")
    assert agg.is_lossy is True
    assert agg.is_executable_schema is False
    assert any("Non-executable" in w for w in agg.warnings)
    agg_parsed = json.loads(agg.text)
    assert len(agg_parsed["tools"]) == 1
    assert agg_parsed["tools"][0]["__repeated"] == 3


def test_json_crusher_deep_nesting_raises_value_error():
    deep = ('{"a":' * 1500) + "1" + ("}" * 1500)
    with pytest.raises(ValueError):
        crush_json(deep, strategy="safe")


# ── Stage 3: Gemini Rewriter & Offline Fallback ────────────────

def test_offline_rewrite_preserves_decimals_urls_and_filenames():
    text = (
        "Hello! Please check config.py and https://example.com/v1.2 before returning 3.14. "
        "Never use inline styles."
    )
    out = _deterministic_offline_rewrite(text, style="pipe_delimited")
    assert "config.py" in out
    assert "https://example.com/v1.2" in out
    assert "3.14" in out


def test_rewrite_prompt_with_mocked_gemini_success():
    mock_client = MagicMock()
    mock_client.models.generate_content.return_value = SimpleNamespace(
        text="Format: JSON | Preamble: omit"
    )
    with patch("engine.prompt_rewriter._GENAI_SDK_AVAILABLE", True), patch(
        "engine.prompt_rewriter.genai"
    ) as mock_genai:
        mock_genai.Client.return_value = mock_client
        res = rewrite_prompt(
            "Please reply in JSON and skip greetings.",
            api_key="fake-test-key",
            model_name="gemini-2.5-flash-lite",
        )
    assert res.was_fallback is False
    assert res.fallback_reason is None
    assert res.model_used == "gemini-2.5-flash-lite"
    assert res.rewritten == "Format: JSON | Preamble: omit"
    # Verify prompt injection delimiter fencing was sent
    sent_contents = mock_client.models.generate_content.call_args.kwargs["contents"]
    assert "<untrusted_prompt>" in sent_contents
    assert "</untrusted_prompt>" in sent_contents


def test_rewrite_prompt_timeout_falls_back_with_reason():
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = TimeoutError("Request timed out")
    with patch("engine.prompt_rewriter._GENAI_SDK_AVAILABLE", True), patch(
        "engine.prompt_rewriter.genai"
    ) as mock_genai, patch("engine.prompt_rewriter.time.sleep"):
        mock_genai.Client.return_value = mock_client
        res = rewrite_prompt(
            "Please reply concisely.",
            api_key="fake-test-key",
            max_retries=1,
        )
    assert res.was_fallback is True
    assert res.fallback_reason == "timeout"
    assert res.rewritten != ""


def test_rewrite_prompt_rejects_oversized_input():
    with pytest.raises(ValueError, match="maximum rewrite limit"):
        rewrite_prompt("x" * 100, max_input_chars=50)


# ── Stage 4: Cache Aligner & Relocation Preview ────────────────

def test_cache_audit_severity_and_relocation_preview(sample_cache_prompt: str):
    audit = audit_cache_prefix(sample_cache_prompt)
    assert len(audit.violations) >= 3
    assert all(v.severity in ("high", "medium", "low") for v in audit.violations)
    assert all(v.category and v.explanation for v in audit.violations)

    relocated, violations, moved_count = preview_cache_relocation(sample_cache_prompt)
    assert moved_count >= 2
    assert "# --- Runtime Context (Relocated Suffix) ---" in relocated
    assert relocated.index("Always output code") < relocated.index("4a2b9f31-7e89-410a-b152-870a319fbc41")

    # Clean prompt still records cache_aligner when stage runs
    pipeline = execute_compression_pipeline("Static instruction only.", content_type="prompt")
    assert "cache_aligner" in pipeline.stages_applied
    assert pipeline.cache_prefix_lines_scanned == 1


# ── Database Migrations, Workspace Isolation & Supabase Hardening ─

def test_sqlite_migration_preserves_legacy_data():
    with tempfile.TemporaryDirectory() as tmp:
        db_file = os.path.join(tmp, "legacy.db")
        # Create old schema without workspace_id or strategy
        conn = sqlite3.connect(db_file)
        conn.executescript(
            """
            CREATE TABLE prompt_templates (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                content TEXT NOT NULL,
                content_type TEXT NOT NULL,
                tags TEXT DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            INSERT INTO prompt_templates VALUES ('id-1', 'Legacy', 'Keep me', 'prompt', '["v1"]', '2026-01-01', '2026-01-01');
            CREATE TABLE compression_runs (
                id TEXT PRIMARY KEY,
                template_id TEXT,
                content_type TEXT NOT NULL,
                original_tokens INTEGER NOT NULL,
                compressed_tokens INTEGER NOT NULL,
                token_reduction_pct REAL NOT NULL,
                estimated_cost_saved REAL NOT NULL,
                processing_time_ms REAL NOT NULL,
                stages_applied TEXT NOT NULL,
                cache_violations_count INTEGER DEFAULT 0,
                created_at TEXT NOT NULL
            );
            """
        )
        conn.commit()
        conn.close()

        adapter = SQLiteAdapter(db_path=db_file, wal_mode=False)
        items = adapter.list_templates()
        assert len(items) == 1
        assert items[0]["name"] == "Legacy"
        assert items[0]["content"] == "Keep me"

        updated = adapter.update_template("id-1", name="Legacy Updated")
        assert updated is not None
        assert updated["name"] == "Legacy Updated"


def test_supabase_adapter_rejects_non_uuid_filter_injection():
    adapter = SupabaseAdapter("https://example.supabase.co", "fake-key")
    mock_http = MagicMock()
    adapter._client = mock_http

    assert adapter.get_template("1' OR '1'='1") is None
    assert adapter.delete_template("id.eq.1") is False
    mock_http.get.assert_not_called()
    mock_http.delete.assert_not_called()
    adapter.close()


# ── API Middleware, Security Headers, CRUD & Stats ─────────────

def test_api_security_headers_and_request_id():
    resp = client.get("/api/health", headers={"X-Request-ID": "req-trace-123456"})
    assert resp.status_code == 200
    assert resp.headers["X-Request-ID"] == "req-trace-123456"
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"
    data = resp.json()
    assert "gemini_configured" in data
    assert "storage_mode" in data
    assert "tokenizer_mode" in data


def test_api_payload_too_large_rejected_413():
    oversized = {"content": "A" * 600_000, "content_type": "prompt"}
    resp = client.post("/api/compress", json=oversized)
    assert resp.status_code == 413
    assert resp.json()["error_code"] == "payload_too_large"


def test_api_template_update_filter_and_workspace_isolation():
    ws_a = {"X-Workspace-Id": "ws_alpha_01"}
    ws_b = {"X-Workspace-Id": "ws_beta_02"}

    created = client.post(
        "/api/templates",
        headers=ws_a,
        json={"name": "Alpha Rule", "content": "Always output JSON", "content_type": "prompt", "tags": ["json"]},
    )
    assert created.status_code == 201
    tid = created.json()["id"]

    # Workspace B cannot see Workspace A's template
    assert client.get(f"/api/templates/{tid}", headers=ws_b).status_code == 404

    # Workspace A can update & search
    upd = client.put(
        f"/api/templates/{tid}",
        headers=ws_a,
        json={"name": "Alpha Rule v2", "tags": ["json", "prod"]},
    )
    assert upd.status_code == 200
    assert upd.json()["name"] == "Alpha Rule v2"

    listed = client.get("/api/templates?search=Alpha&tag=prod", headers=ws_a)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    assert client.delete(f"/api/templates/{tid}", headers=ws_a).status_code == 200


def test_api_preview_relocation_and_clear_stats():
    ws = {"X-Workspace-Id": "ws_stats_clear"}
    client.post(
        "/api/compress",
        headers=ws,
        json={"content": "2026-12-13T10:00:00Z\nStatic instruction.", "content_type": "prompt"},
    )
    stats_before = client.get("/api/stats", headers=ws).json()
    assert stats_before["total_runs"] >= 1

    cleared = client.delete("/api/stats", headers=ws)
    assert cleared.status_code == 200
    assert cleared.json()["cleared"] is True

    stats_after = client.get("/api/stats", headers=ws).json()
    assert stats_after["total_runs"] == 0

    prev = client.post(
        "/api/cache-audit/preview-relocation",
        json={"content": "Session: 123e4567-e89b-12d3-a456-426614174000\nBe concise."},
    )
    assert prev.status_code == 200
    assert prev.json()["relocated_line_count"] == 1


def test_rate_limiter_sliding_window():
    limiter = SlidingWindowRateLimiter()
    assert limiter.allow("1.2.3.4:rewrite", limit=2)[0] is True
    assert limiter.allow("1.2.3.4:rewrite", limit=2)[0] is True
    allowed, retry_after = limiter.allow("1.2.3.4:rewrite", limit=2)
    assert allowed is False
    assert retry_after >= 1
