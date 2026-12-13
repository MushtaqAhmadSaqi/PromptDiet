# Changelog

## v0.3.0 — Full-Stack Workbench Transformation
- **Backend Correctness & Security**:
  - Added Python 3.9+ compatibility alongside Python 3.12 Docker runtime.
  - Fixed `log_deduplicator.py` to emit `k`-line `deque` context before errors, preserve multiline stack traces, and ignore zero-error summaries.
  - Split `json_crusher.py` into explicit `safe` (lossless), `balanced`, `aggressive` (lossy with warnings), and `custom` strategies.
  - Updated `tokenizer.py` to preserve signed negative token/cost deltas and label exact vs heuristic counts transparently.
  - Hardened `prompt_rewriter.py` with configurable `GEMINI_MODEL`, timeouts, retries, prompt-injection delimiters, and sentence-safe offline rules.
  - Added `SecurityAndRequestMiddleware` (413 payload cap, 429 rate limiting, security headers, `X-Request-ID`), `run_in_threadpool`, sanitized error handlers, SQLite idempotent migrations, and Supabase UUID validation + RLS SQL.
- **Frontend Redesign & Architecture**:
  - Replaced dark-only indigo theme with semantic Dark (`#101210` / `#C6F36B`) and Light (`#F5F6F2` / `#416B21`) tokens, custom geometric SVG logo, and `Geist` + `Inter` + `JetBrains Mono` typography.
  - Built 7-view architecture: Overview Landing Page, 4-Mode Workbench, Template Library, Real Analytics, API Docs, Settings, About, and `⌘K` Command Palette.
  - Built real LCS `diffEngine.js` with Side-by-Side, Inline, Raw Output, Pipeline Breakdown, collapsible hunks, and change navigation.
  - Removed unused `three` 3D cube and decorative motion modal; added Vitest + React Testing Library suite, ESLint 9, and GitHub Actions CI.
