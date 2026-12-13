# PromptDiet API Documentation

Base URL (local): `http://localhost:7860`  
Interactive Swagger UI: `/docs`  
Optional Workspace Header: `X-Workspace-Id: <3-64 chars [A-Za-z0-9_-]>` (defaults to `local`)

## Endpoints

### `GET /api/health`
Returns service health, configured Gemini model status (never exposes keys), storage mode (`sqlite` or `supabase`), tokenizer mode, and max payload limit.

### `POST /api/compress`
Runs deterministic optimization stages (`log_deduplicator`, `json_crusher`, `cache_aligner`).

Request body:
```json
{
  "content": "...",
  "content_type": "auto | log | json | prompt",
  "strategy": "safe | balanced | aggressive | custom",
  "stages": { "log_dedup": true, "json_crush": true, "cache_audit": true },
  "options": {
    "log_context_lines": 3,
    "preserve_error_context": true,
    "strip_boilerplate_keys": true,
    "dedup_arrays": false,
    "strip_descriptions": false,
    "cache_prefix_ratio": 0.2
  },
  "pricing_model": "gpt-4o",
  "custom_price_per_million": null,
  "record_telemetry": true
}
```

### `POST /api/rewrite`
Explicitly triggers Stage 3 declarative prompt rewriting using configured Gemini (`GEMINI_API_KEY`) or deterministic fallback.

### `POST /api/cache-audit/preview-relocation`
Returns a non-destructive diff preview relocating volatile prefix lines to a `# --- Runtime Context (Relocated Suffix) ---` block.

### `GET /api/fixtures`
Returns the 3 bundled demo fixtures (`build-log`, `mcp-schema`, `cache-busting-prompt`).

### `GET / POST / PUT / DELETE /api/templates`
Workspace-scoped template CRUD (`search`, `content_type`, `tag`, `limit`, `offset` supported on `GET /api/templates`).

### `GET / DELETE /api/stats`
Retrieves or clears recorded compression run telemetry for the active workspace.
