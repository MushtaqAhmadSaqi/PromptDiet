# PromptDiet — Complete Repository Audit

> **Audit Date:** 2026-12-13
> **Auditor:** Principal Full-Stack Engineering & Product Team
> **Repository:** `https://github.com/MushtaqAhmadSaqi/PromptDiet.git` (commit `eeaa250`)

---

## 1. Current Architecture Overview

PromptDiet is a full-stack monorepo consisting of three directories:

- **`backend/` (Python / FastAPI / SQLite / optional Supabase PostgREST)**
  - `main.py` exposes health, compression (`POST /api/compress`), Gemini rewriting (`POST /api/rewrite`), demo fixtures (`GET /api/fixtures`), template CRUD (`GET/POST/DELETE /api/templates`), and cumulative stats (`GET /api/stats`).
  - `engine/` contains 4 stages + tokenization: `log_deduplicator.py`, `json_crusher.py`, `prompt_rewriter.py`, `cache_aligner.py`, and `tokenizer.py`.
  - `db/` implements an `AbstractRepository` protocol (`repository.py`) with `SQLiteAdapter` (`sqlite_adapter.py`) and `SupabaseAdapter` (`supabase_adapter.py`).
- **`frontend/` (React 18 / Vite 6 / Tailwind CSS 3)**
  - Single-page workbench (`src/App.jsx`) composed of `Layout`, `StageToggles`, `DemoSwitcher`, `MetricsDashboard`, `SplitPaneEditor`, `DiffView`, `CacheWarnings`, `StageBreakdownView`, `TemplateManager`, `KeyboardShortcutsModal`, `MotionShowcaseModal`, and lazy-loaded `TokenCompressor3D` (Three.js).
  - Client-side fallback engine (`src/utils/localEngine.js`) mirrors Stages 1–4 in JS when the backend is unreachable.
- **`remotion/` (Remotion 4)**
  - Contains `PromptDietShowcase.tsx` and `theme.ts` for generating promotional motion graphics.

---

## 2. Baseline Verification & Environment Findings

| Check | Command | Baseline Result | Notes |
|---|---|---|---|
| Backend pytest suite | `backend/.venv/bin/python -m pytest backend/tests/ -v` | **FAILED collection (8 errors)** | System Python is `3.9.6`; backend files use PEP 604 `X \| Y` unions without `from __future__ import annotations`, raising `TypeError` on import. |
| Backend `tiktoken` dependency | `backend/requirements.txt` | **Missing** | `tiktoken` was used in `backend/engine/tokenizer.py` but omitted from `requirements.txt`. |
| Frontend `node_modules` | `frontend/` | **Not installed** | Added clean `npm install` + removed unused `three` dependency; baseline Vite build then failed only on `TokenCompressor3D.jsx` importing `three`. |
| Frontend tests & lint | `frontend/package.json` | **Missing** | No ESLint config, no Vitest/Testing Library suite, no `lint` or `test` scripts. |
| Root `package-lock.json` | `./package-lock.json` | **Orphan file (89 bytes)** | Empty root lockfile with `"packages": {}` unrelated to `frontend/` or `remotion/`. |

---

## 3. Identified Problems (With File References, Severity & Priority)

### Critical / High Severity

1. **JSON & MCP Schema Crusher mutates executable schemas by default (`backend/engine/json_crusher.py:28-86`, `frontend/src/utils/localEngine.js:138-183`)**
   - **Problem:** Default behavior strips `$schema`, `examples`, and all `x-*` extensions, AND injects non-standard `"__repeated": N` keys into object arrays or `"[repeated N more times]"` strings into primitive arrays. Executable MCP tool definitions and JSON Schemas become non-executable/invalid schemas without any Safe/lossless mode or warning.
   - **Fix:** Introduce explicit compression strategies (`safe` = 100% lossless minification, `balanced` = minification + optional boilerplate strip without array mutation, `aggressive` = lossy array collapsing + nested description removal with `is_executable_schema=False` and explicit warnings, `custom` = explicit toggles). Default workbench JSON/MCP mode to `safe`.

2. **Log Deduplicator drops context buffer & misclassifies stack traces / zero-error summaries (`backend/engine/log_deduplicator.py:25-31, 98-137`)**
   - **Problem:**
     - `context_buffer = deque(maxlen=k)` is populated on line 136 and cleared on line 124, **never emitted** before errors—making `LOG_CONTEXT_LINES` dead code.
     - Multiline stack trace continuation lines (e.g., `    at renderWithHooks (...)`, `    File "...", line ...`, `    raise ...`) that lack `ERROR` keywords are hashed and can be collapsed if repeated or adjacent.
     - `_RE_ERROR_HEURISTIC` matches `0 errors`, `errors: 0`, or `no failures` as critical errors.
   - **Fix:** Emit up to `k` trailing buffered context lines when breaking out of a collapsed repeating run into an error; preserve indented stack-frame continuation lines while inside an error trace; exclude explicit zero-error phrases unless accompanied by real error markers; normalize CRLF/LF cleanly.

3. **Token Savings Clamped to Zero & Tokenizer Transparency Missing (`backend/engine/tokenizer.py:135-141`, `frontend/src/utils/localEngine.js:269-270`)**
   - **Problem:** `tokens_saved = max(0, orig_tokens - comp_tokens)` hides negative savings when a compression/rewrite stage expands output tokens. Additionally, `tiktoken` was omitted from `requirements.txt`, and `metrics` never indicate whether counts are exact (`cl100k_base`) or heuristic (`regex-bpe-estimate`).
   - **Fix:** Return true signed `tokens_saved` and `token_reduction_pct`, add `tiktoken>=0.7.0` to `requirements.txt`, and expose `tokenizer_used` and `is_exact_token_count` in `CompressionMetrics`.

4. **Gemini Rewriter blocks async loop, hardcodes model, lacks timeouts/retries & prompt-injection fencing (`backend/engine/prompt_rewriter.py:70-140`, `backend/main.py:190-238`)**
   - **Problem:**
     - `model_name="gemini-3.5-flash-lite"` is hardcoded in `prompt_rewriter.py` and referenced in docs without env configuration.
     - `rewrite_system_prompt` (`async def`) invokes synchronous Gemini HTTP calls and synchronous DB I/O directly on FastAPI's event loop.
     - No explicit HTTP timeout, no transient retry policy, no input length limit, no untrusted-input delimiter fencing against prompt injection, and exceptions are swallowed into a generic `"deterministic-fallback-after-error"` without diagnostic reason or separate rewrite cost tracking.
     - `_deterministic_offline_rewrite` splits on bare `.` (`re.split(r"[;\n\.]+", ...)`), breaking decimals (`3.14`), filenames (`migrate.py`), URLs, and `datetime.now()`.
   - **Fix:** Configure `GEMINI_MODEL` in `Settings` (default `gemini-2.5-flash-lite`), enforce timeouts/retries/input caps, wrap untrusted user input in `<untrusted_prompt>` delimiters, return structured `fallback_reason` and `rewrite_estimated_cost_usd`, run sync work in `starlette.concurrency.run_in_threadpool`, and fix sentence-boundary splitting in offline rewrite.

5. **FastAPI Security, Error Sanitization & Event-Loop Blocking (`backend/main.py:67-239`)**
   - **Problem:**
     - Raw `str(exc)` returned to clients in HTTP 500 responses (information disclosure risk).
     - No request payload size limits, no rate limiting on `/api/compress` or `/api/rewrite`, no `X-Request-ID` correlation headers, and no HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
     - Telemetry insertion errors silently swallowed (`except Exception: pass`) with zero logging.
     - Unauthenticated `/api/templates` exposes shared backend templates globally if deployed publicly.
   - **Fix:** Add `middleware.py` (payload limit 413, sliding-window rate limiter 429, request IDs, security headers), sanitize 500 error responses, log sanitized internal errors, add workspace scoping (`X-Workspace-Id`) and `ENABLE_SHARED_CLOUD_TEMPLATES=false` guard in production cloud mode.

6. **Supabase PostgREST Filter Injection & Connection Waste (`backend/db/supabase_adapter.py:38-146`)**
   - **Problem:** `template_id` is interpolated directly into PostgREST query strings (`?id=eq.{template_id}`), `delete_template` returns `True` even if no row matched, `get_cumulative_savings` fetches every row in `compression_runs` into memory, and a new `httpx.Client` is instantiated per method call.
   - **Fix:** Validate UUID format strictly before querying, use `params={...}` query dictionaries, reuse a shared `httpx.Client`, verify deleted representation length, and document/provide `supabase_rls.sql`.

### Medium Severity

7. **Python 3.9 Compatibility Break (`backend/config.py`, `backend/schemas.py`, `backend/engine/*.py`, `backend/db/*.py`)**
   - **Problem:** Files use `X | Y` type unions without `from __future__ import annotations`, preventing execution on macOS system Python 3.9.6.
   - **Fix:** Add `from __future__ import annotations` and `Optional`/`Union` in Pydantic models across all backend modules while retaining full Python 3.12 compatibility.

8. **SQLite Connection & Migration Gaps (`backend/db/sqlite_adapter.py:23-62`)**
   - **Problem:** Missing `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, optional WAL mode, `update_template`, pagination/filtering, and safe idempotent column migrations (`_run_migrations`).
   - **Fix:** Add pragmas, idempotent schema migrations, `update_template`, filtered/paginated `list_templates`, `get_analytics`, and `clear_analytics`.

9. **Frontend Diff Viewer is Not a Real Diff (`frontend/src/components/DiffView.jsx:1-75`)**
   - **Problem:** Only renders `compressed` lines with green/red styling for `[previous line repeated` or `error`; does not compare original vs compressed lines, has no side-by-side diff, no unchanged section collapsing, and no change navigation.
   - **Fix:** Build `src/lib/diffEngine.js` (Myers/LCS line diff with large-input fast-path) and `DiffViewer.jsx` supporting Side-by-Side Diff, Inline Diff, `+`/`-` indicators, collapsible unchanged hunks, Prev/Next change navigation, and synchronized scrolling.

10. **Misleading Claims & Unconfirmed Mutations in Frontend (`frontend/src/components/CacheWarnings.jsx:33`, `StageBreakdownView.jsx:45-46`, `App.jsx:147-159`)**
    - **Problem:**
      - `CacheWarnings.jsx` claims *"cuts latency by 50%–80%"* without provider telemetry, and `Auto-Fix` mutates the editor immediately without preview.
      - `StageBreakdownView.jsx` hardcodes Stage 4 `applied: true` and claims `"100% Cacheable"` even when Stage 4 is disabled.
      - `App.jsx` binds `Cmd+Enter` to external Gemini Rewrite instead of deterministic optimization, and binds `Cmd+K` to Templates instead of a Command Palette.
    - **Fix:** Replace unverified claims with accurate technical explanations; add a Preview Relocation diff modal before applying suffix relocation; reflect actual `stages_applied`; bind `Cmd+Enter` to deterministic Optimize and `Cmd+K` to Command Palette.

11. **Design System, Light Mode, Bloat & Missing Product Pages (`frontend/`)**
    - **Problem:** Generic dark-only `slate-950` + `indigo/violet` styling, unused heavy `three` dependency (`TokenCompressor3D.jsx`), decorative `MotionShowcaseModal.jsx`, no light mode, no `ErrorBoundary`, no landing/overview page, no dedicated Analytics, API Docs, Settings, or About views.
    - **Fix:** Implement the complete dark (`#101210` / `#C6F36B`) and light (`#F5F6F2` / `#416B21`) semantic token system, custom geometric SVG brand identity, consolidated `Geist` + `Inter` + `JetBrains Mono` typography, and cohesive 7-route architecture.

### Low Severity

12. **Documentation & Licensing Gaps (`readme.md`, `ARCHITECTURE.md`, `LICENSE`)**
    - **Problem:** `readme.md` links to `https://github.com/your-username/PromptDiet.git`, `vercel.json` has placeholder `YOUR-HF-SPACE-NAME`, no root `LICENSE` file exists, and orphan `package-lock.json` sits at root.
    - **Fix:** Add MIT `LICENSE`, update `readme.md` with actual repo URL and reproducible benchmarks, synchronize `ARCHITECTURE.md`, add `docs/*` suite, and remove orphan root `package-lock.json`.

---

## 4. Implementation Roadmap

1. **Phase 1:** Audit & Planning (`docs/REPOSITORY_AUDIT.md`, `docs/IMPLEMENTATION_PLAN.md`)
2. **Phase 2:** Backend Engine Correctness, Persistence, FastAPI Middleware & Tests
3. **Phase 3:** Design Tokens, Brand Identity, Typography, Layout & Core Primitives
4. **Phase 4:** IDE Workbench, 4 Modes, Strategy Controls, Diff Viewer, Metrics & Cache Audit
5. **Phase 5:** Landing Page, Template Library, Analytics, API Docs, Settings, About & Command Palette
6. **Phase 6:** Frontend Tests, ESLint, Benchmarks, CI Workflow, Remotion & Documentation
7. **Phase 7:** Dead Code Removal & Full End-to-End Verification
