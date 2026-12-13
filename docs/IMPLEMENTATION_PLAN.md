# PromptDiet — Transformation Implementation Plan

## Phase 0 — Environment & Baseline ✅
- [x] Create `backend/.venv` and install backend dependencies (`fastapi`, `pydantic`, `google-genai`, `tiktoken`, `pytest`, `httpx`)
- [x] Update `frontend/package.json` (remove `three`, add Vitest + React Testing Library + ESLint 9) and install packages
- [x] Run baseline verification and capture exact failures

## Phase 1 — Audit & Planning ✅
- [x] Inspect entire repository (`backend/`, `frontend/`, `remotion/`, docs, configs)
- [x] Document findings in `docs/REPOSITORY_AUDIT.md`
- [x] Write `docs/IMPLEMENTATION_PLAN.md`

## Phase 2 — Backend Engine, Persistence, API & Security ✅
- [x] Add Python 3.9+ compatibility (`from __future__ import annotations`, `Optional`/`Union`)
- [x] Fix `tokenizer.py` (signed negative savings, exact vs heuristic flag, updated pricing)
- [x] Fix `log_deduplicator.py` (k-line context buffer emission, multiline stack traces, zero-error filter)
- [x] Upgrade `json_crusher.py` (Safe/Balanced/Aggressive/Custom strategies, schema validity & warnings)
- [x] Enhance `cache_aligner.py` (severity, category, explanation, relocation preview)
- [x] Harden `prompt_rewriter.py` (configurable model, timeout, retries, prompt-injection delimiters, fallback reasons, sentence-safe offline rules)
- [x] Upgrade `sqlite_adapter.py` & `supabase_adapter.py` (pragmas, idempotent migrations, analytics, UUID validation, shared client)
- [x] Add `middleware.py` & harden `main.py` (threadpool execution, sanitized errors, payload cap, rate limit, security headers, request IDs, workspace scoping)
- [x] Expand `backend/tests/` and verify 100% pytest pass rate

## Phase 3 — Design Foundation & Brand Identity ✅
- [x] Create custom geometric SVG brand mark & favicon
- [x] Implement semantic dark (`#101210` / `#C6F36B`) and light (`#F5F6F2` / `#416B21`) CSS tokens & Tailwind mapping
- [x] Load `Geist`, `Inter`, and `JetBrains Mono` with zero-flash theme initialization
- [x] Build modular UI primitives, `ErrorBoundary`, `CommandPalette`, `AppShell`, and centralized `apiClient`

## Phase 4 — Workbench Transformation ✅
- [x] Implement 4 dedicated optimization modes (Prompt, Build Log, JSON & MCP, KV-Cache)
- [x] Implement Safe / Balanced / Aggressive / Custom controls wired to backend options
- [x] Build `CodeEditorPane` with synchronized line numbers, jump-to-line, undo/redo, file validation, and size limits
- [x] Build `DiffViewer` (Side-by-Side, Inline, Raw Output, Pipeline Breakdown, hunk collapsing & navigation)
- [x] Build `MetricsBar`, `CacheAuditPanel` (preview relocation modal), and explicit `GeminiRewriteBar`

## Phase 5 — Supporting Experiences ✅
- [x] Redesign `LandingPage` with live interactive hero demo, reproducible benchmark explorer, architecture, and privacy matrix
- [x] Upgrade `TemplatesView` (create, edit, duplicate, search, tags, filter, sort, preview, validated import/export, confirm delete)
- [x] Build `AnalyticsView`, `ApiDocsView`, `SettingsView`, and `AboutView`

## Phase 6 — Testing, Benchmarks, CI, Remotion & Docs ✅
- [x] Write Vitest + RTL tests (`diffEngine`, `localEngine`, `App`)
- [x] Configure ESLint 9 and verify `npm run lint`, `npm test`, `npm run build`
- [x] Run `backend/scripts/benchmark.py` and record reproducible results in `docs/BENCHMARKS.md`
- [x] Add `.github/workflows/ci.yml`, `LICENSE`, `supabase_rls.sql`, and update `remotion/`, `readme.md`, `ARCHITECTURE.md`, and `docs/*`

## Phase 7 — Final Cleanup & Verification ✅
- [x] Remove obsolete components (`TokenCompressor3D.jsx`, `MotionShowcaseModal.jsx`, `InteractiveComparisonSlider.jsx`) and orphan root `package-lock.json`
- [x] Re-run full backend + frontend verification suite
