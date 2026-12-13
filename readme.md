# PromptDiet

> **Make every token count.**  
> AI context engineering and token optimization workbench for build logs, MCP/JSON schemas, system prompts, and KV-cache prefix auditing.

[![Python 3.9+ / 3.12](https://img.shields.io/badge/Python-3.9%2B%20%7C%203.12-blue.svg)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688.svg)](https://fastapi.tiangolo.com)
[![React 18](https://img.shields.io/badge/React-18.3-61dafb.svg)](https://react.dev)
[![Tests](https://img.shields.io/badge/Tests-62%20pytest%20%7C%2011%20vitest-brightgreen.svg)](.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## Overview

PromptDiet helps developers and AI engineers eliminate mechanical context bloat before payloads hit model APIs:

1. **Stage 1 — Build Log Compressor**: Single-pass $O(N)$ sliding-window deduplication normalizing timestamps, hex pointers, PIDs, and UUIDs while preserving critical error lines, multiline stack traces, and `k` preceding context lines.
2. **Stage 2 — JSON & MCP Schema Optimizer**: Explicit strategy separation between **Safe** (100% lossless minification keeping executable schemas intact), **Balanced** (removes `$schema`, `examples`, `x-*` metadata), and **Aggressive** (lossy array deduplication + nested description removal with clear non-executable warnings).
3. **Stage 3 — Declarative Prompt Rewriter**: Explicit user-triggered compression using configurable Google Gemini (`GEMINI_MODEL`, default `gemini-2.5-flash-lite`) with timeout, transient retries, prompt-injection delimiter fencing, and an offline deterministic fallback.
4. **Stage 4 — KV-Cache Prefix Auditor**: Scans prompt prefixes for volatile tokens (ISO timestamps, UUIDs, Unix epochs, session/request IDs, runtime clock calls) with clickable `L:C` coordinates, severity levels, and a non-destructive suffix relocation diff preview.

---

## Architecture

```mermaid
flowchart LR
    Client["React + Vite Client\n(Split Editor, LCS Diff, Local Fallback)"]
    API["FastAPI Backend\n(Security Middleware, Threadpool, Pipeline)"]
    Engine["Deterministic Stages 1, 2, 4\n+ Tokenizer (tiktoken / regex estimate)"]
    Gemini["Google Gemini API\n(Stage 3 Opt-in Only)"]
    DB["SQLite (Local) / Supabase REST\n(Workspace-Scoped Persistence)"]

    Client -->|"POST /api/compress"| API
    Client -->|"POST /api/rewrite (explicit)"| API
    API --> Engine
    API -->|"Stage 3"| Gemini
    API --> DB
```

See [ARCHITECTURE.md](ARCHITECTURE.md) and [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) for full details.

---

## Reproducible Benchmarks

Measured locally using `backend/.venv/bin/python backend/scripts/benchmark.py` (Python `3.9.6`, Darwin `x86_64`, median over 10 runs, offline `regex-bpe-estimate` tokenizer):

| Workload | Original | Optimized | Token Delta | Median Time |
|---|---:|---:|---:|---:|
| Build Log (400 lines) | 50,743 B / 21,786 tok | 988 B / 403 tok | -98.15% | 19.10 ms |
| Build Log (5,002 lines repeated) | 345,093 B / 150,039 tok | 407 B / 171 tok | -99.89% | 132.88 ms |
| MCP Schema 50 tools (`safe`) | 34,108 B / 8,647 tok | 21,280 B / 4,619 tok | -46.58% | 3.85 ms |
| MCP Schema 50 tools (`balanced`) | 34,108 B / 8,647 tok | 15,586 B / 3,277 tok | -62.10% | 4.00 ms |
| MCP Schema 50 tools (`aggressive`) | 34,108 B / 8,647 tok | 8,496 B / 1,637 tok | -81.07% | 3.74 ms |
| System Prompt Cache Audit | 4,175 B / 1,349 tok | 4,175 B / 1,349 tok | 0.00% (4 findings) | 0.62 ms |

See [docs/BENCHMARKS.md](docs/BENCHMARKS.md) for methodology and exact environment details.

---

## Local Setup

### Prerequisites
- Python 3.9+ (3.12 recommended; Docker uses Python 3.12)
- Node.js 18+

### 1. Backend
```bash
git clone https://github.com/MushtaqAhmadSaqi/PromptDiet.git
cd PromptDiet
cp .env.example .env

python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt

# Run unit, security, and end-to-end tests
backend/.venv/bin/python -m pytest backend/tests/ -v
backend/.venv/bin/python backend/tests/test_full_system.py

# Start FastAPI server (port 7860)
cd backend && ../.venv/bin/uvicorn main:app --host 0.0.0.0 --port 7860 --reload
```
Wait — from `backend/`, run `.venv/bin/uvicorn main:app --host 0.0.0.0 --port 7860 --reload`. Swagger UI is served at `http://localhost:7860/docs`.

### 2. Frontend
```bash
cd frontend
npm install
npm run lint
npm test
npm run dev
```
The workbench opens at `http://localhost:5173` and proxies `/api/*` to `http://localhost:7860`.

---

## Privacy & Limitations

- **Browser-local mode**: Diffing, local fallback compression, browser-local templates (`localStorage`), and browser-local analytics run locally without leaving your device.
- **FastAPI backend**: When connected, `/api/compress` sends payload text to your configured FastAPI server. Run telemetry records only token counts, latencies, and stages applied—never raw prompts.
- **Google Gemini**: Stage 3 transmits prompt text to Google Gemini **only** when you explicitly click "Rewrite with Gemini" and `GEMINI_API_KEY` is configured on the server.
- **Estimates vs Billing**: Cost savings are hypothetical estimates using reference per-million-token input rates. Provider KV-cache behavior varies by vendor and model.

---

## Deployment

- **Backend (Hugging Face Spaces / Docker)**: `backend/Dockerfile` builds on `python:3.12-slim` as non-root user `user` (`UID 1000`) exposing port `7860`.
- **Frontend (Vercel)**: Set Root Directory to `frontend` and configure `VITE_API_URL` (or update `frontend/vercel.json` rewrite destination).
- **Database**: Uses local SQLite by default (`data/promptdiet.db`), or optional Supabase PostgREST over HTTPS with Row Level Security (`backend/db/supabase_rls.sql`).

---

## Documentation

- [Repository Audit](docs/REPOSITORY_AUDIT.md)
- [Implementation Plan](docs/IMPLEMENTATION_PLAN.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Benchmarks](docs/BENCHMARKS.md)
- [Security](docs/SECURITY.md)
- [Changelog](docs/CHANGELOG.md)

## License

MIT License — Copyright (c) 2026 Mushtaq Ahmad Saqi. See [LICENSE](LICENSE).
