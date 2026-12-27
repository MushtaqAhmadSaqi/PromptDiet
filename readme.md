<div align="center">

# PromptDiet

**Make every token count.**

An open-source AI context engineering and token optimization workbench for build logs, MCP/JSON tool schemas, system prompts, and KV-cache prefix auditing.

[![Python](https://img.shields.io/badge/Python-3.9%2B%20%7C%203.12-3776AB?logo=python&logoColor=white)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=101210)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Tests](https://img.shields.io/badge/Tests-62%20pytest%20%7C%2011%20vitest-416B21)](.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-EBCB82)](LICENSE)

[Features](#features) · [Pipeline](#the-4-stage-pipeline) · [Benchmarks](#benchmarks) · [Quick Start](#quick-start) · [API Usage](#api-usage) · [Architecture](#architecture) · [Deployment](#deployment) · [Security](#security--privacy)

</div>

---

## Why PromptDiet?

Agentic coding tools and multi-turn LLM workflows routinely waste context budget on mechanical noise:

- **Repetitive build logs** burn thousands of tokens while burying stack traces and exit codes.
- **Verbose JSON & MCP tool schemas** ship formatting whitespace, `$schema` boilerplate, and redundant metadata on every request.
- **Conversational system prompts** carry filler prose that inflates repeated input costs.
- **Dynamic prefix variables** (timestamps, UUIDs, request IDs, clock calls) placed at the start of a prompt can disrupt provider KV-cache prefix reuse.

PromptDiet applies fast, transparent, **deterministic compression first** and reserves optional LLM rewriting strictly for explicit, user-triggered prose optimization.

---

## Features

- **4-Mode IDE Workbench** — Dedicated modes for **Prompt Optimizer**, **Build Log Compressor**, **JSON & MCP Optimizer**, and **KV-Cache Auditor**.
- **Explicit Optimization Strategies** — Choose **Safe** (lossless, default for structured JSON), **Balanced** (strips non-executable metadata), **Aggressive** (lossy with explicit non-executable warnings), or **Custom** (per-option control).
- **Real LCS Diff Viewer** — Side-by-Side Diff (with optional synchronized scrolling), Inline Unified Diff, Raw Output, Pipeline Breakdown, collapsible unchanged hunks, and Prev/Next change navigation.
- **Non-Destructive KV-Cache Audit** — Clickable `L:C` violation coordinates jump directly to the input line, with a **Preview Relocation to Suffix** diff modal before any edits are applied.
- **Honest Metrics & Token Transparency** — Reports signed token/cost deltas (never clamping negative expansions to zero), distinguishes exact `tiktoken` BPE counts from heuristic estimates, and tracks hypothetical input savings separately from Gemini rewrite costs.
- **Template Library & Analytics** — Workspace-scoped CRUD with search, tags, filters, sorting, validated JSON import/export, and real run-history analytics with clear Browser-Local vs Backend scope.
- **Offline-First Resilience** — Mirrors Stages 1–4 in a deterministic browser fallback engine when the FastAPI backend is unreachable, while surfacing `4xx`/`413`/`429` backend errors directly.
- **Keyboard-First UX & Themes** — `⌘/Ctrl+K` Command Palette, `⌘/Ctrl+Enter` Optimize, Dark (`#101210` / `#C6F36B`) and Light (`#F5F6F2` / `#416B21`) modes respecting `prefers-reduced-motion`.

---

## The 4-Stage Pipeline

| Stage | Module | What It Does | Behavior |
| :---: | :--- | :--- | :--- |
| **1** | **Log Deduplicator** | Normalizes ISO timestamps, clock times, hex addresses, PIDs, and UUIDs before collapsing consecutive repeats into `[previous line repeated N times]`. | Preserves error lines, multiline stack traces, and `k` preceding context lines via `deque(maxlen=k)`. Ignores `0 errors` summaries. |
| **2** | **JSON & MCP Optimizer** | Minifies whitespace and optionally strips boilerplate (`$schema`, `examples`, `x-*`) or collapses identical array items. | `safe` is 100% lossless and executable; `aggressive` marks output as lossy / non-executable (`__repeated`). |
| **3** | **Prompt Rewriter** | Rewrites verbose narrative instructions into dense `pipe_delimited`, `bullet`, or `minimal` constraints. | Explicit opt-in only via configurable Google Gemini (`GEMINI_MODEL`, default `gemini-2.5-flash-lite`) with offline sentence-safe deterministic fallback. |
| **4** | **KV-Cache Prefix Auditor** | Scans the configurable prefix window for volatile timestamps, UUIDs, Unix epochs, session/request IDs, and runtime clock calls. | Emits severity, category, explanation, exact `L:C` coordinates, and a previewable suffix relocation diff. |

---

## Benchmarks

Reproducible measurements generated via `backend/.venv/bin/python backend/scripts/benchmark.py` (`Python 3.9.6`, `Darwin x86_64`, median over 10 runs, offline `regex-bpe-estimate` tokenizer):

| Workload | Original | Optimized | Token Delta | Median Time |
| :--- | ---: | ---: | ---: | ---: |
| Build Log (`build_log_400_lines.txt`) | 50,743 B / 21,786 tok | 988 B / 403 tok | **-98.15%** | 18.79 ms |
| Build Log (5,002 lines repeated, synthetic) | 345,093 B / 150,039 tok | 407 B / 171 tok | **-99.89%** | 132.17 ms |
| Build Log (5,000 lines alternating, synthetic) | 274,999 B / 119,999 tok | 274,999 B / 119,999 tok | 0.00% | 135.71 ms |
| MCP Schema 50 tools (`safe`) | 34,108 B / 8,647 tok | 21,280 B / 4,619 tok | **-46.58%** | 3.87 ms |
| MCP Schema 50 tools (`balanced`) | 34,108 B / 8,647 tok | 15,586 B / 3,277 tok | **-62.10%** | 3.92 ms |
| MCP Schema 50 tools (`aggressive`) | 34,108 B / 8,647 tok | 8,496 B / 1,637 tok | **-81.07%** | 3.72 ms |
| System Prompt Cache Audit | 4,175 B / 1,349 tok | 4,175 B / 1,349 tok | 0.00% (4 findings) | 0.62 ms |
| Offline Deterministic Prompt Rewriter | 4,175 B / 1,349 tok | 3,907 B / 1,281 tok | -5.04% | 0.96 ms |

> Full methodology and environment details are documented in [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["React 18 + Vite Client"]
        UI["7-View App & Split Workbench"]
        Diff["LCS Diff Engine"]
        Local["Browser Fallback Engine"]
    end

    subgraph Backend["FastAPI Service"]
        MW["Middleware\n(Request ID, Headers, 413 Cap, 429 Limit)"]
        API["REST Routers\n(run_in_threadpool)"]
        Engine["Deterministic Stages 1, 2, 4\n+ Tokenizer"]
        Repo["Repository Interface\n(SQLite / Supabase REST)"]
    end

    subgraph External["External (Optional)"]
        Gemini["Google Gemini API\n(Stage 3 Opt-In Only)"]
        Supa["Supabase PostgREST + RLS"]
    end

    UI -->|"POST /api/compress"| MW
    UI -->|"POST /api/rewrite"| MW
    MW --> API
    API --> Engine
    API --> Repo
    Engine -->|"Explicit click only"| Gemini
    Repo -->|"Cloud mode"| Supa
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for module-level details.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, Vite 6, Tailwind CSS 3, Lucide React, Geist / Inter / JetBrains Mono |
| **Backend** | Python 3.9+ / 3.12, FastAPI, Pydantic v2, Uvicorn, `httpx`, `tiktoken`, `google-genai` |
| **Persistence** | SQLite (WAL mode, idempotent migrations) or optional Supabase PostgREST with RLS |
| **Testing & QA** | `pytest`, Vitest, React Testing Library, jsdom, ESLint 9, GitHub Actions CI |
| **Deployment** | Docker (Hugging Face Spaces, non-root UID `1000`), Vercel SPA |
| **Motion (Optional)** | Remotion 4 (`remotion/`) |

---

## Project Structure

```text
PromptDiet/
├── backend/
│   ├── engine/          # Stages 1-4 pipeline & tokenizer
│   ├── db/              # Repository protocol, SQLite, Supabase & RLS SQL
│   ├── fixtures/        # Bundled log, MCP schema, and system prompt fixtures
│   ├── scripts/         # Reproducible benchmark runner
│   ├── tests/           # Unit, security, regression, and E2E system tests
│   ├── config.py        # Pydantic environment settings
│   ├── main.py          # FastAPI app & hardened endpoints
│   ├── middleware.py    # Security headers, request IDs, payload cap & rate limiter
│   ├── schemas.py       # Pydantic v2 API contracts
│   └── Dockerfile       # Non-root Python 3.12 container (port 7860)
├── frontend/
│   ├── src/
│   │   ├── components/  # Reusable UI primitives, CommandPalette & AppShell
│   │   ├── features/    # landing, workbench, templates, analytics, docs, settings, about
│   │   ├── hooks/       # useCompression, useTheme, useUndoRedo, useDebounce, useToast
│   │   ├── lib/         # diffEngine, localEngine, pricing, formatters, localAnalytics
│   │   ├── services/    # Centralized timeout/abort-aware apiClient
│   │   ├── styles/      # Semantic Dark & Light CSS tokens
│   │   └── __tests__/   # Vitest + React Testing Library suites
│   ├── eslint.config.js
│   ├── tailwind.config.js
│   ├── vercel.json
│   └── vite.config.js
├── docs/                # Audit, plan, design system, API, benchmarks, security, changelog
├── remotion/            # Optional promo showcase composition
├── .github/workflows/   # CI pipeline (backend pytest + frontend lint/test/build)
├── ARCHITECTURE.md
├── .env.example
└── LICENSE
```

---

## Quick Start

### Prerequisites

- **Python** 3.9+ (3.12 recommended; Docker runs Python 3.12)
- **Node.js** 18+

### 1. Clone & Configure Environment

```bash
git clone https://github.com/MushtaqAhmadSaqi/PromptDiet.git
cd PromptDiet
cp .env.example .env
```

### 2. Backend Setup

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt

# Run tests & benchmarks
backend/.venv/bin/python -m pytest backend/tests/ -v
backend/.venv/bin/python backend/tests/test_full_system.py
backend/.venv/bin/python backend/scripts/benchmark.py

# Start FastAPI server on port 7860
cd backend
.venv/bin/uvicorn main:app --host 0.0.0.0 --port 7860 --reload
```

Interactive OpenAPI docs are available at `http://localhost:7860/docs`.

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run lint
npm test
npm run dev
```

The workbench opens at `http://localhost:5173` and proxies `/api/*` requests to `http://localhost:7860`.

### 4. Docker (Optional)

```bash
docker build -t promptdiet-backend ./backend
docker run --rm -p 7860:7860 --env-file .env promptdiet-backend
```

---

## Environment Variables

Copy [.env.example](.env.example) to `.env`. None of the optional external keys are required to run PromptDiet locally.

| Variable | Default | Description |
| :--- | :--- | :--- |
| `ENVIRONMENT` | `local` | `local`, `production`, or `test` |
| `PORT` | `7860` | Server port |
| `CORS_ORIGINS` | `["http://localhost:5173"]` | Allowed CORS origins (JSON array) |
| `MAX_PAYLOAD_BYTES` | `512000` | Maximum HTTP request body size in bytes |
| `RATE_LIMIT_COMPRESS_PER_MIN` | `120` | Per-IP rate limit for `/api/compress` |
| `RATE_LIMIT_REWRITE_PER_MIN` | `15` | Per-IP rate limit for `/api/rewrite` |
| `SQLITE_PATH` | `data/promptdiet.db` | Local SQLite database path (relative to `backend/`) |
| `SQLITE_WAL_MODE` | `true` | Enable SQLite WAL journal mode |
| `GEMINI_API_KEY` | — | Optional Google AI Studio key (server-side only) |
| `GEMINI_MODEL` | `gemini-2.5-flash-lite` | Configurable Gemini model for Stage 3 |
| `GEMINI_TIMEOUT_SECONDS` | `20.0` | Timeout for Gemini API calls |
| `GEMINI_MAX_RETRIES` | `2` | Retries on transient `429`/`503` errors |
| `MAX_REWRITE_CHARS` | `24000` | Maximum characters accepted by `/api/rewrite` |
| `SUPABASE_URL` | — | Optional Supabase project URL |
| `SUPABASE_KEY` | — | Optional Supabase key (server-side only) |
| `ENABLE_SHARED_CLOUD_TEMPLATES` | `false` | Keeps unauthenticated cloud templates disabled by default |
| `VITE_API_URL` | *(empty)* | Frontend API base URL for separate backend deployments |

---

## API Usage

### Health Check
```bash
curl -s http://localhost:7860/api/health
```

### Safe JSON Compression
```bash
curl -s -X POST http://localhost:7860/api/compress \
  -H "Content-Type: application/json" \
  -d '{
    "content": "{\n  \"$schema\": \"https://json-schema.org/draft/2020-12/schema\",\n  \"name\": \"read_file\"\n}",
    "content_type": "json",
    "strategy": "safe"
  }'
```

### Declarative Prompt Rewrite (Stage 3)
```bash
curl -s -X POST http://localhost:7860/api/rewrite \
  -H "Content-Type: application/json" \
  -d '{
    "content": "Hello! Please always reply in JSON and never add greetings.",
    "style": "pipe_delimited",
    "max_output_tokens": 200
  }'
```

### KV-Cache Suffix Relocation Preview
```bash
curl -s -X POST http://localhost:7860/api/cache-audit/preview-relocation \
  -H "Content-Type: application/json" \
  -d '{"content": "Session: 123e4567-e89b-12d3-a456-426614174000\nAlways output JSON."}'
```

Full endpoint documentation is available in [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md).

---

## Testing & CI

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs both jobs on pushes and pull requests to `main`:

- **Backend (Python 3.12)**: `python -m pytest tests/ -v` and `python tests/test_full_system.py`
- **Frontend (Node 20)**: `npm ci`, `npm run lint`, `npm test`, and `npm run build`

---

## Deployment

- **Backend (Hugging Face Spaces / Docker)**: Push `backend/` to a Docker Space. [backend/Dockerfile](backend/Dockerfile) runs as non-root `user` (`UID 1000`) on port `7860`.
- **Frontend (Vercel)**: Import the repository with Root Directory set to `frontend`, configure `VITE_API_URL` (or update the rewrite target in [frontend/vercel.json](frontend/vercel.json)), and deploy.
- **Database (Optional Supabase)**: Apply [backend/db/supabase_rls.sql](backend/db/supabase_rls.sql) in the Supabase SQL Editor to enable workspace Row Level Security before setting `SUPABASE_URL` and `SUPABASE_KEY`.

---

## Security & Privacy

- **Browser-local mode**: Diffing, offline fallback compression, browser-local templates (`localStorage`), and local analytics never leave your device.
- **FastAPI backend**: When connected, `/api/compress` sends content to your configured FastAPI host. Run telemetry records aggregate token counts, latencies, and stages—never raw prompts.
- **External AI (Google Gemini)**: Prompt text is sent to Google Gemini **only** when you explicitly click **Rewrite with Gemini** and `GEMINI_API_KEY` is configured on the server. Untrusted user prompts are fenced inside `<untrusted_prompt>` tags.
- **API Hardening**: Enforces `500 KB` payload limits (`413`), sliding-window rate limits (`429`), security headers, sanitized `500` errors with `X-Request-ID`, workspace scoping (`X-Workspace-Id`), parameterized SQLite queries, and UUID validation against PostgREST filter injection.

See [docs/SECURITY.md](docs/SECURITY.md) for the complete security architecture.

### Known Limitations

- Token counts use cached `tiktoken (cl100k_base)` when available and fall back to `regex-bpe-estimate` when offline (`is_exact_token_count: false`).
- Cost savings are hypothetical estimates based on reference per-million-token input rates, not billed invoice amounts.
- KV-cache prefix auditing flags volatile prefix tokens; actual cache-hit behavior, minimum prefix thresholds, and latency vary by LLM provider.

---

## Documentation

| Document | Description |
| :--- | :--- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System overview and backend/frontend module breakdown |
| [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Dark/Light color tokens, typography, spacing, and surface rules |
| [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) | REST endpoint reference and request/response contracts |
| [docs/BENCHMARKS.md](docs/BENCHMARKS.md) | Reproducible benchmark methodology and measured results |
| [docs/SECURITY.md](docs/SECURITY.md) | Security controls, data boundaries, and Supabase RLS |
| [docs/REPOSITORY_AUDIT.md](docs/REPOSITORY_AUDIT.md) | Initial audit findings and remediation tracker |
| [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) | Phased transformation checklist |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | Release history and v0.3.0 transformation notes |

---

## Contributing

Contributions, bug reports, and pull requests are welcome.

1. Fork the repository and create a feature branch.
2. Make focused changes following existing module boundaries and semantic CSS tokens.
3. Run backend tests (`pytest`) and frontend checks (`npm run lint && npm test && npm run build`).
4. Open a pull request describing the problem, solution, and verification steps.

---

## License

MIT License — Copyright (c) 2026 **Mushtaq Ahmad Saqi**. See [LICENSE](LICENSE) for full text.
