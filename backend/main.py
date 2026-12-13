from __future__ import annotations

from contextlib import asynccontextmanager
import logging
import os
import re
import time
from typing import AsyncGenerator, List, Optional

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from config import settings
from db.repository import get_repository
from engine import execute_compression_pipeline
from engine.cache_aligner import preview_cache_relocation
from engine.prompt_rewriter import rewrite_prompt
from engine.tokenizer import compute_token_metrics, count_tokens_detailed
from middleware import SecurityAndRequestMiddleware
from schemas import (
    CacheRelocationRequest,
    CacheRelocationResponse,
    CacheViolation,
    CompressRequest,
    CompressResponse,
    CompressionMetrics,
    FixtureResponse,
    RewriteRequest,
    RewriteResponse,
    TemplateCreate,
    TemplateList,
    TemplateResponse,
    TemplateUpdate,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("promptdiet.api")

_RE_WORKSPACE_ID = re.compile(r"^[A-Za-z0-9_-]{3,64}$")

repo = get_repository()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Lifespan context manager for startup and clean resource teardown."""
    yield
    try:
        repo.close()
    except Exception as exc:
        logger.warning("Error closing repository on shutdown: %s", type(exc).__name__)


app = FastAPI(
    title="PromptDiet API",
    description="AI Context Engineering & Token Optimization Workbench API",
    version="0.3.0",
    lifespan=lifespan,
)

# Security headers, request IDs, payload limits & rate limits
app.add_middleware(
    SecurityAndRequestMiddleware,
    max_payload_bytes=settings.max_payload_bytes,
    compress_limit_per_min=settings.rate_limit_compress_per_min,
    rewrite_limit_per_min=settings.rate_limit_rewrite_per_min,
    environment=settings.environment,
)

# CORS Middleware (never pair wildcard origins with allow_credentials=True)
_cors_origins = settings.cors_origins if settings.cors_origins else [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
_use_wildcard = settings.environment == "local" and "*" in _cors_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if _use_wildcard else _cors_origins,
    allow_credentials=not _use_wildcard,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Sanitize unexpected errors so internal traces or secrets never leak to clients."""
    request_id = getattr(request.state, "request_id", None)
    logger.exception(
        "Unhandled server error request_id=%s path=%s exc_type=%s",
        request_id,
        request.url.path,
        type(exc).__name__,
    )
    return JSONResponse(
        status_code=500,
        content={
            "error_code": "internal_error",
            "detail": "An unexpected internal error occurred. Check server logs with the request ID.",
            "request_id": request_id,
        },
    )


def _resolve_workspace(request: Request, *, template_access: bool = False) -> str:
    """Resolve and validate workspace isolation scope from X-Workspace-Id header."""
    raw_ws = request.headers.get("X-Workspace-Id")
    if raw_ws is None or raw_ws.strip() == "":
        workspace = "local"
    else:
        candidate = raw_ws.strip()
        if not _RE_WORKSPACE_ID.match(candidate):
            raise HTTPException(
                status_code=400,
                detail="Invalid X-Workspace-Id header (must be 3-64 alphanumeric, '-' or '_' characters).",
            )
        workspace = candidate

    # Prevent anonymous public cloud exposure of shared templates unless explicitly enabled
    if (
        template_access
        and settings.environment == "production"
        and settings.supabase_url
        and not settings.enable_shared_cloud_templates
        and workspace == "local"
    ):
        raise HTTPException(
            status_code=403,
            detail="Cloud template storage requires a scoped workspace or browser-local storage when shared cloud templates are disabled.",
        )

    return workspace


def _to_cache_violations(items) -> List[CacheViolation]:
    return [
        CacheViolation(
            line_number=v.line_number,
            column=v.column,
            matched_text=v.matched_text,
            pattern_name=v.pattern_name,
            suggestion=v.suggestion,
            severity=v.severity,
            category=v.category,
            explanation=v.explanation,
        )
        for v in items
    ]


@app.get("/api/health")
async def health_check():
    """Service health, configured provider availability, and storage mode."""
    sample_tok = count_tokens_detailed("PromptDiet")
    return {
        "status": "healthy",
        "service": "PromptDiet",
        "version": "0.3.0",
        "environment": settings.environment,
        "gemini_configured": bool(settings.gemini_api_key),
        "gemini_model": settings.gemini_model,
        "storage_mode": "supabase" if (settings.supabase_url and settings.supabase_key) else "sqlite",
        "tokenizer_mode": sample_tok.tokenizer_used,
        "max_payload_bytes": settings.max_payload_bytes,
    }


@app.post("/api/compress", response_model=CompressResponse)
async def compress_payload(payload: CompressRequest, request: Request):
    """Execute the deterministic compression pipeline against the provided content."""
    workspace_id = _resolve_workspace(request)
    try:
        res = await run_in_threadpool(
            execute_compression_pipeline,
            content=payload.content,
            content_type=payload.content_type,
            strategy=payload.strategy,
            enable_log_dedup=payload.stages.log_dedup,
            enable_json_crush=payload.stages.json_crush,
            enable_cache_audit=payload.stages.cache_audit,
            log_context_lines=(
                payload.options.log_context_lines
                if payload.options.log_context_lines is not None
                else settings.log_context_lines
            ),
            preserve_error_context=payload.options.preserve_error_context,
            strip_boilerplate_keys=payload.options.strip_boilerplate_keys,
            dedup_arrays=payload.options.dedup_arrays,
            strip_descriptions=payload.options.strip_descriptions,
            cache_prefix_ratio=(
                payload.options.cache_prefix_ratio
                if payload.options.cache_prefix_ratio is not None
                else settings.cache_prefix_ratio
            ),
            pricing_model=payload.pricing_model,
            custom_price_per_million=payload.custom_price_per_million,
        )

        metrics = CompressionMetrics(
            original_chars=len(payload.content),
            compressed_chars=len(res.compressed),
            original_bytes=len(payload.content.encode("utf-8")),
            compressed_bytes=len(res.compressed.encode("utf-8")),
            original_tokens=res.metrics.original_tokens,
            compressed_tokens=res.metrics.compressed_tokens,
            tokens_saved=res.metrics.tokens_saved,
            token_reduction_pct=res.metrics.reduction_pct,
            estimated_cost_saved_usd=res.metrics.cost_saved_usd,
            processing_time_ms=res.processing_time_ms,
            gemini_token_estimate=res.metrics.gemini_estimate,
            tokenizer_used=res.metrics.tokenizer_used,
            is_exact_token_count=res.metrics.is_exact_token_count,
            pricing_model=res.metrics.pricing_model,
            price_per_million_usd=res.metrics.price_per_million_usd,
        )

        violations = _to_cache_violations(res.cache_violations)

        if payload.record_telemetry and payload.content.strip():
            try:
                await run_in_threadpool(
                    repo.record_compression_run,
                    content_type=res.resolved_content_type,
                    original_tokens=res.metrics.original_tokens,
                    compressed_tokens=res.metrics.compressed_tokens,
                    token_reduction_pct=res.metrics.reduction_pct,
                    estimated_cost_saved=res.metrics.cost_saved_usd,
                    processing_time_ms=res.processing_time_ms,
                    stages_applied=res.stages_applied,
                    cache_violations_count=len(violations),
                    workspace_id=workspace_id,
                    strategy=payload.strategy,
                    original_chars=len(payload.content),
                    compressed_chars=len(res.compressed),
                )
            except Exception as tel_exc:
                logger.warning(
                    "Telemetry recording failed (non-fatal) request_id=%s err=%s",
                    getattr(request.state, "request_id", None),
                    type(tel_exc).__name__,
                )

        return CompressResponse(
            original=res.original,
            compressed=res.compressed,
            resolved_content_type=res.resolved_content_type,
            metrics=metrics,
            cache_violations=violations,
            stages_applied=res.stages_applied,
            warnings=res.warnings,
            is_lossy=res.is_lossy,
            is_executable_schema=res.is_executable_schema,
            cache_prefix_lines_scanned=res.cache_prefix_lines_scanned,
        )
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Compression failed request_id=%s", getattr(request.state, "request_id", None))
        raise HTTPException(status_code=500, detail="Compression failed internally.") from exc


@app.post("/api/cache-audit/preview-relocation", response_model=CacheRelocationResponse)
async def preview_cache_suffix_relocation(payload: CacheRelocationRequest):
    """Return a non-destructive diff preview moving volatile prefix lines to the prompt suffix."""
    relocated, violations, count = await run_in_threadpool(
        preview_cache_relocation,
        payload.content,
        prefix_ratio=payload.prefix_ratio,
    )
    return CacheRelocationResponse(
        original=payload.content,
        relocated=relocated,
        violations=_to_cache_violations(violations),
        relocated_line_count=count,
    )


# ── Template Library Endpoints ─────────────────────────────────

@app.post("/api/templates", response_model=TemplateResponse, status_code=201)
async def create_template(payload: TemplateCreate, request: Request):
    """Save a new prompt or log template to the persistence store."""
    workspace_id = _resolve_workspace(request, template_access=True)
    try:
        record = await run_in_threadpool(
            repo.save_template,
            name=payload.name,
            content=payload.content,
            content_type=payload.content_type,
            tags=payload.tags,
            workspace_id=workspace_id,
        )
        return TemplateResponse(**record)
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Failed to save template request_id=%s", getattr(request.state, "request_id", None))
        raise HTTPException(status_code=500, detail="Failed to save template.") from exc


@app.get("/api/templates", response_model=TemplateList)
async def list_templates(
    request: Request,
    search: Optional[str] = Query(default=None, max_length=100),
    content_type: Optional[str] = Query(default=None, pattern="^(log|json|prompt)$"),
    tag: Optional[str] = Query(default=None, max_length=32),
    limit: int = Query(default=100, ge=1, le=250),
    offset: int = Query(default=0, ge=0),
):
    """List saved templates sorted by last update with optional filtering & pagination."""
    workspace_id = _resolve_workspace(request, template_access=True)
    try:
        items = await run_in_threadpool(
            repo.list_templates,
            workspace_id=workspace_id,
            search=search,
            content_type=content_type,
            tag=tag,
            limit=limit,
            offset=offset,
        )
        return TemplateList(
            templates=[TemplateResponse(**item) for item in items],
            total=len(items),
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Failed to list templates request_id=%s", getattr(request.state, "request_id", None))
        raise HTTPException(status_code=500, detail="Failed to list templates.") from exc


@app.get("/api/templates/{template_id}", response_model=TemplateResponse)
async def get_template_by_id(template_id: str, request: Request):
    """Retrieve a single template by ID."""
    workspace_id = _resolve_workspace(request, template_access=True)
    record = await run_in_threadpool(repo.get_template, template_id, workspace_id=workspace_id)
    if not record:
        raise HTTPException(status_code=404, detail="Template not found")
    return TemplateResponse(**record)


@app.put("/api/templates/{template_id}", response_model=TemplateResponse)
async def update_template_by_id(template_id: str, payload: TemplateUpdate, request: Request):
    """Update an existing template by ID."""
    workspace_id = _resolve_workspace(request, template_access=True)
    record = await run_in_threadpool(
        repo.update_template,
        template_id,
        name=payload.name,
        content=payload.content,
        content_type=payload.content_type,
        tags=payload.tags,
        workspace_id=workspace_id,
    )
    if not record:
        raise HTTPException(status_code=404, detail="Template not found")
    return TemplateResponse(**record)


@app.delete("/api/templates/{template_id}")
async def delete_template_by_id(template_id: str, request: Request):
    """Delete a template by ID."""
    workspace_id = _resolve_workspace(request, template_access=True)
    deleted = await run_in_threadpool(repo.delete_template, template_id, workspace_id=workspace_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Template not found")
    return {"deleted": True, "id": template_id}


# ── Telemetry Analytics Endpoints ──────────────────────────────

@app.get("/api/stats")
async def get_cumulative_stats(request: Request):
    """Cumulative token and cost savings telemetry for the active workspace."""
    workspace_id = _resolve_workspace(request)
    try:
        return await run_in_threadpool(repo.get_cumulative_savings, workspace_id=workspace_id)
    except Exception as exc:
        logger.exception("Failed to fetch stats request_id=%s", getattr(request.state, "request_id", None))
        raise HTTPException(status_code=500, detail="Failed to fetch stats.") from exc


@app.delete("/api/stats")
async def clear_cumulative_stats(request: Request):
    """Clear recorded compression runs for the active workspace."""
    workspace_id = _resolve_workspace(request)
    try:
        deleted = await run_in_threadpool(repo.clear_analytics, workspace_id=workspace_id)
        return {"cleared": True, "deleted_runs": deleted}
    except Exception as exc:
        logger.exception("Failed to clear stats request_id=%s", getattr(request.state, "request_id", None))
        raise HTTPException(status_code=500, detail="Failed to clear stats.") from exc


# ── Stage 3: Declarative Prompt Rewriter (Gemini) ──────────────

@app.post("/api/rewrite", response_model=RewriteResponse)
async def rewrite_system_prompt(payload: RewriteRequest, request: Request):
    """Rewrite a verbose narrative system prompt into dense declarative constraints."""
    workspace_id = _resolve_workspace(request)
    try:
        start_time = time.perf_counter()
        res = await run_in_threadpool(
            rewrite_prompt,
            content=payload.content,
            api_key=settings.gemini_api_key,
            max_output_tokens=payload.max_output_tokens,
            style=payload.style,
            model_name=settings.gemini_model,
            timeout_seconds=settings.gemini_timeout_seconds,
            max_retries=settings.gemini_max_retries,
            max_input_chars=settings.max_rewrite_chars,
        )
        latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

        metrics_raw = compute_token_metrics(
            res.original,
            res.rewritten,
            model=payload.pricing_model,
            custom_price_per_million=payload.custom_price_per_million,
        )
        metrics = CompressionMetrics(
            original_chars=len(res.original),
            compressed_chars=len(res.rewritten),
            original_bytes=len(res.original.encode("utf-8")),
            compressed_bytes=len(res.rewritten.encode("utf-8")),
            original_tokens=metrics_raw.original_tokens,
            compressed_tokens=metrics_raw.compressed_tokens,
            tokens_saved=metrics_raw.tokens_saved,
            token_reduction_pct=metrics_raw.reduction_pct,
            estimated_cost_saved_usd=metrics_raw.cost_saved_usd,
            processing_time_ms=latency_ms,
            gemini_token_estimate=metrics_raw.gemini_estimate,
            tokenizer_used=metrics_raw.tokenizer_used,
            is_exact_token_count=metrics_raw.is_exact_token_count,
            pricing_model=metrics_raw.pricing_model,
            price_per_million_usd=metrics_raw.price_per_million_usd,
        )

        if payload.record_telemetry and payload.content.strip():
            try:
                await run_in_threadpool(
                    repo.record_compression_run,
                    content_type="prompt",
                    original_tokens=metrics_raw.original_tokens,
                    compressed_tokens=metrics_raw.compressed_tokens,
                    token_reduction_pct=metrics_raw.reduction_pct,
                    estimated_cost_saved=metrics_raw.cost_saved_usd,
                    processing_time_ms=latency_ms,
                    stages_applied=[f"gemini_rewriter ({res.model_used})"],
                    cache_violations_count=0,
                    workspace_id=workspace_id,
                    strategy="rewrite",
                    original_chars=len(res.original),
                    compressed_chars=len(res.rewritten),
                )
            except Exception as tel_exc:
                logger.warning(
                    "Rewrite telemetry recording failed (non-fatal) request_id=%s err=%s",
                    getattr(request.state, "request_id", None),
                    type(tel_exc).__name__,
                )

        return RewriteResponse(
            original=res.original,
            rewritten=res.rewritten,
            metrics=metrics,
            gemini_model_used=res.model_used,
            was_fallback=res.was_fallback,
            fallback_reason=res.fallback_reason,
            rewrite_estimated_cost_usd=res.rewrite_estimated_cost_usd,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Prompt rewrite failed request_id=%s", getattr(request.state, "request_id", None))
        raise HTTPException(status_code=500, detail="Prompt rewrite failed internally.") from exc


@app.get("/api/fixtures", response_model=List[FixtureResponse])
async def list_demo_fixtures():
    """Retrieve pre-loaded demo fixtures for one-click testing in the workbench."""
    base_dir = os.path.dirname(os.path.abspath(__file__))
    fixtures_dir = os.path.join(base_dir, "fixtures")

    def _read_fixture(filename: str, fallback: str) -> str:
        path = os.path.join(fixtures_dir, filename)
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                return f.read()
        return fallback

    log_content = await run_in_threadpool(
        _read_fixture,
        "build_log_400_lines.txt",
        "INFO compiling...\nINFO compiling...\nERROR Build failed!",
    )
    json_content = await run_in_threadpool(
        _read_fixture,
        "mcp_schema_50_tools.json",
        '{"tools": []}',
    )
    prompt_content = await run_in_threadpool(
        _read_fixture,
        "system_prompt_800_words.txt",
        "System Prompt\nSession: 123e4567\nInstructions: code",
    )

    return [
        FixtureResponse(
            id="build-log",
            name="Webpack & Jest Build Log (400 Lines)",
            description="Compacts 400+ lines of repetitive compilation logs while preserving stack traces and preceding context.",
            content=log_content,
            content_type="log",
        ),
        FixtureResponse(
            id="mcp-schema",
            name="MCP Tool Schema (50 Tools)",
            description="Demonstrates Safe lossless JSON minification vs Balanced metadata stripping vs Aggressive deduplication.",
            content=json_content,
            content_type="json",
        ),
        FixtureResponse(
            id="cache-busting-prompt",
            name="System Prompt with Cache-Busting Prefix",
            description="Audits prompt prefix for volatile variables (UUID, ISO timestamp, request ID) and offers rewrite compression.",
            content=prompt_content,
            content_type="prompt",
        ),
    ]
