# PromptDiet — Architecture Document

> **Version:** 0.3.0 · **Updated:** 2026-12-13

## 1. System Overview

PromptDiet is a full-stack AI context engineering workbench combining a deterministic Python/FastAPI optimization pipeline with a modular React + Vite + Tailwind CSS workbench and browser-local deterministic fallback.

```mermaid
flowchart LR
    subgraph Client["React 18 + Vite Client"]
        Routes["Landing / Workbench / Templates / Analytics / Docs / Settings"]
        Editor["Split-Pane Editor + LCS Diff"]
        LocalFallback["Browser Deterministic Fallback Engine"]
    end

    subgraph Server["FastAPI Backend"]
        MW["Middleware: Request ID, Security Headers, 413 Payload Cap, Rate Limiter"]
        RoutesAPI["REST API (run_in_threadpool)"]
        Pipeline["4-Stage Engine + Tokenizer"]
        Repo["AbstractRepository (SQLite / Supabase REST)"]
    end

    subgraph External["External (Optional)"]
        Gemini["Google Gemini API (Stage 3 Opt-in)"]
        Supa["Supabase PostgREST + RLS"]
    end

    Editor -->|"POST /api/compress"| MW
    Editor -->|"POST /api/rewrite"| MW
    MW --> RoutesAPI
    RoutesAPI --> Pipeline
    RoutesAPI --> Repo
    Pipeline -->|"Explicit Stage 3"| Gemini
    Repo -->|"Cloud mode"| Supa
```

## 2. Backend Modules

- `backend/main.py` — FastAPI lifecycle, exception sanitization, workspace isolation (`X-Workspace-Id`), non-blocking `run_in_threadpool` handlers.
- `backend/middleware.py` — `SecurityAndRequestMiddleware` (`X-Request-ID`, OWASP headers, 500 KB payload cap, sliding-window per-IP rate limiting).
- `backend/config.py` — Pydantic Settings (`gemini_model`, timeouts, retries, payload/rate limits, SQLite WAL, Supabase flags).
- `backend/schemas.py` — Validated Pydantic v2 request/response contracts supporting `safe`, `balanced`, `aggressive`, and `custom` strategies.
- `backend/engine/`
  - `log_deduplicator.py` — Single-pass $O(N)$ normalization, $k$-line `deque` context restoration, multiline stack-trace preservation, zero-error exclusion.
  - `json_crusher.py` — Lossless `safe` minification, `balanced` metadata removal, `aggressive` array deduplication + lossy warnings, recursion guard.
  - `prompt_rewriter.py` — Configurable Gemini client with timeout, transient retries, `<untrusted_prompt>` injection delimiters, fallback reasons, and sentence-safe offline rules.
  - `cache_aligner.py` — Prefix scanner with severity/category/explanation fields and `preview_cache_relocation()`.
  - `tokenizer.py` — Cached `tiktoken` or regex BPE fallback, signed (unclamped) token/cost deltas, explicit `is_exact_token_count` labeling.
- `backend/db/`
  - `repository.py`, `sqlite_adapter.py` (WAL, foreign keys, idempotent migrations, workspace scoping, analytics), `supabase_adapter.py` (UUID validation, persistent `httpx.Client`), `supabase_rls.sql`.

## 3. Frontend Modules

- `frontend/src/styles/tokens.css` — Semantic CSS variables for Dark (`#101210` / `#C6F36B`) and Light (`#F5F6F2` / `#416B21`) modes.
- `frontend/src/services/apiClient.js` — Timeout-aware fetch client with `AbortController`, `ApiError`, and idempotent GET retries.
- `frontend/src/lib/` — `diffEngine.js` (Myers/LCS diff + large-input fast-path), `localEngine.js`, `pricing.js`, `formatters.js`, `localAnalytics.js`.
- `frontend/src/hooks/` — `useCompression.js` (stale-response sequence guard), `useTheme.js`, `useUndoRedo.js`, `useDebounce.js`, `useLocalStorage.js`, `useToast.js`.
- `frontend/src/features/` — `landing/`, `workbench/`, `templates/`, `analytics/`, `docs/`, `settings/`, `about/`.
