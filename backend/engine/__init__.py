"""PromptDiet Compression Engine.

Coordinates the 4-stage optimization pipeline:
- Stage 1: Log Deduplicator
- Stage 2: JSON & MCP Schema Crusher
- Stage 3: Declarative Prompt Rewriter (Gemini + deterministic fallback)
- Stage 4: KV-Cache Prefix Auditor
"""

from __future__ import annotations

import time
from typing import List, NamedTuple, Optional

from engine.cache_aligner import CacheViolation, audit_cache_prefix
from engine.json_crusher import crush_json
from engine.log_deduplicator import deduplicate_log
from engine.tokenizer import TokenMetrics, compute_token_metrics


class PipelineOutput(NamedTuple):
    original: str
    compressed: str
    resolved_content_type: str
    metrics: TokenMetrics
    processing_time_ms: float
    cache_violations: List[CacheViolation]
    stages_applied: List[str]
    warnings: List[str] = []
    is_lossy: bool = False
    is_executable_schema: Optional[bool] = None
    cache_prefix_lines_scanned: int = 0


def auto_detect_content_type(text: str) -> str:
    """Heuristic content type detector: json, log, or prompt."""
    stripped = text.strip()
    if (stripped.startswith("{") and stripped.endswith("}")) or (
        stripped.startswith("[") and stripped.endswith("]")
    ):
        return "json"
    if any(k in text for k in ("INFO", "ERROR", "WARN", "DEBUG", "Traceback", "Exception")):
        return "log"
    return "prompt"


def execute_compression_pipeline(
    content: str,
    content_type: str = "auto",
    strategy: str = "balanced",
    enable_log_dedup: bool = True,
    enable_json_crush: bool = True,
    enable_cache_audit: bool = True,
    log_context_lines: int = 3,
    preserve_error_context: bool = True,
    strip_boilerplate_keys: Optional[bool] = None,
    dedup_arrays: Optional[bool] = None,
    strip_descriptions: Optional[bool] = None,
    cache_prefix_ratio: float = 0.2,
    pricing_model: str = "gpt-4o",
    custom_price_per_million: Optional[float] = None,
) -> PipelineOutput:
    """Execute the configured deterministic compression stages."""
    start_time = time.perf_counter()

    resolved_type = (
        auto_detect_content_type(content)
        if content_type == "auto"
        else content_type
    )

    current_text = content
    stages_applied: List[str] = []
    warnings: List[str] = []
    violations: List[CacheViolation] = []
    is_lossy = False
    is_executable_schema: Optional[bool] = None
    cache_lines_scanned = 0

    # Strategy defaults for log context lines
    effective_context_lines = log_context_lines
    if strategy == "safe":
        effective_context_lines = max(log_context_lines, 5)
    elif strategy == "aggressive":
        effective_context_lines = min(log_context_lines, 1)

    # Stage 1: Log Deduplication
    if enable_log_dedup and resolved_type in ("log", "auto"):
        res = deduplicate_log(
            current_text,
            context_lines=effective_context_lines,
            preserve_error_context=preserve_error_context,
        )
        stages_applied.append("log_deduplicator")
        if res.text != current_text or res.reduction_pct > 0:
            current_text = res.text

    # Stage 2: JSON & MCP Schema Crusher
    if enable_json_crush and resolved_type in ("json", "auto"):
        try:
            if strategy == "custom":
                jres = crush_json(
                    current_text,
                    strip_boilerplate_keys=(
                        True if strip_boilerplate_keys is None else strip_boilerplate_keys
                    ),
                    dedup_arrays=(False if dedup_arrays is None else dedup_arrays),
                    strip_descriptions=(
                        False if strip_descriptions is None else strip_descriptions
                    ),
                    strategy="custom",
                )
            else:
                jres = crush_json(current_text, strategy=strategy)  # type: ignore[arg-type]

            current_text = jres.text
            stages_applied.append("json_crusher")
            is_lossy = jres.is_lossy
            is_executable_schema = jres.is_executable_schema
            warnings.extend(jres.warnings)
        except ValueError as exc:
            warnings.append(f"JSON optimization skipped: {exc}")

    # Stage 4: KV-Cache Prefix Auditor
    if enable_cache_audit and resolved_type in ("prompt", "auto"):
        audit = audit_cache_prefix(content, prefix_ratio=cache_prefix_ratio)
        violations = audit.violations
        cache_lines_scanned = audit.prefix_lines_scanned
        stages_applied.append("cache_aligner")

    metrics = compute_token_metrics(
        content,
        current_text,
        model=pricing_model,
        custom_price_per_million=custom_price_per_million,
    )
    latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

    return PipelineOutput(
        original=content,
        compressed=current_text,
        resolved_content_type=resolved_type,
        metrics=metrics,
        processing_time_ms=latency_ms,
        cache_violations=violations,
        stages_applied=stages_applied,
        warnings=warnings,
        is_lossy=is_lossy,
        is_executable_schema=is_executable_schema,
        cache_prefix_lines_scanned=cache_lines_scanned,
    )
