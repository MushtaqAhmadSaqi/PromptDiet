# PromptDiet Security & Privacy Architecture

## Implemented Controls

1. **Payload & Abuse Protection (`backend/middleware.py`)**
   - Rejects `POST`/`PUT`/`PATCH` bodies exceeding `MAX_PAYLOAD_BYTES` (default 512,000 bytes) with HTTP `413`.
   - Sliding-window per-IP rate limiting on `/api/compress` (`120/min`) and `/api/rewrite` (`15/min`) returning HTTP `429` + `Retry-After`.
   - Security headers attached to every response: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `X-Request-ID`.

2. **Safe AI Integration (`backend/engine/prompt_rewriter.py`)**
   - `GEMINI_API_KEY` stays strictly server-side and is never returned in `/api/health` or error messages.
   - Untrusted user prompts are fenced inside `<untrusted_prompt>...</untrusted_prompt>` delimiters.
   - Requests enforce explicit HTTP timeouts (`GEMINI_TIMEOUT_SECONDS`), bounded input lengths (`MAX_REWRITE_CHARS`), and controlled retries.

3. **Persistence & Injection Safety (`backend/db/`)**
   - SQLite uses parameterized `?` queries, `PRAGMA foreign_keys = ON`, and workspace scoping (`X-Workspace-Id`).
   - Supabase adapter validates canonical UUIDs before PostgREST queries to prevent filter injection, and `backend/db/supabase_rls.sql` provides Row Level Security policies.
   - When `ENVIRONMENT=production` with Supabase enabled and `ENABLE_SHARED_CLOUD_TEMPLATES=false`, anonymous shared `"local"` template access is blocked (`403`), keeping personal templates browser-local.

4. **Error Sanitization (`backend/main.py`)**
   - Unhandled exceptions return sanitized JSON (`internal_error` + `request_id`) without stack traces or raw user payloads.
