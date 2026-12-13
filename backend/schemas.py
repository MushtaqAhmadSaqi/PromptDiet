from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


CompressionStrategy = Literal["safe", "balanced", "aggressive", "custom"]
ContentTypeInput = Literal["log", "json", "prompt", "auto"]
TemplateContentType = Literal["log", "json", "prompt"]


class StageConfig(BaseModel):
    """Configuration toggles for individual deterministic compression stages."""

    log_dedup: bool = Field(default=True, description="Enable Stage 1 Log Deduplicator")
    json_crush: bool = Field(default=True, description="Enable Stage 2 JSON/MCP Crusher")
    cache_audit: bool = Field(default=True, description="Enable Stage 4 KV-Cache Prefix Auditor")


class CompressionOptions(BaseModel):
    """Fine-grained options applied when using custom or tuned optimization modes."""

    log_context_lines: Optional[int] = Field(default=None, ge=0, le=20)
    preserve_error_context: bool = Field(default=True)
    strip_boilerplate_keys: Optional[bool] = Field(default=None)
    dedup_arrays: Optional[bool] = Field(default=None)
    strip_descriptions: Optional[bool] = Field(default=None)
    cache_prefix_ratio: Optional[float] = Field(default=None, ge=0.05, le=1.0)


class CompressRequest(BaseModel):
    """Payload for POST /api/compress."""

    content: str = Field(..., description="Raw text to compress (log, json, prompt)")
    content_type: ContentTypeInput = Field(
        default="auto", description="Content classification"
    )
    strategy: CompressionStrategy = Field(
        default="balanced",
        description="Optimization strategy: safe (lossless), balanced, aggressive, or custom",
    )
    stages: StageConfig = Field(default_factory=StageConfig)
    options: CompressionOptions = Field(default_factory=CompressionOptions)
    pricing_model: str = Field(default="gpt-4o", max_length=64)
    custom_price_per_million: Optional[float] = Field(default=None, ge=0.0, le=500.0)
    record_telemetry: bool = Field(default=True)


class CacheViolation(BaseModel):
    """Single KV-cache prefix violation coordinate and suggestion."""

    line_number: int
    column: int
    matched_text: str
    pattern_name: str
    suggestion: str
    severity: Literal["high", "medium", "low"] = "high"
    category: str = "Volatile Token"
    explanation: str = ""


class CompressionMetrics(BaseModel):
    """Quantitative telemetry for compression results."""

    original_chars: int
    compressed_chars: int
    original_bytes: int = 0
    compressed_bytes: int = 0
    original_tokens: int
    compressed_tokens: int
    tokens_saved: int
    token_reduction_pct: float
    estimated_cost_saved_usd: float
    processing_time_ms: float
    gemini_token_estimate: Optional[int] = None
    tokenizer_used: str = "regex-bpe-estimate"
    is_exact_token_count: bool = False
    pricing_model: str = "gpt-4o"
    price_per_million_usd: float = 2.5


class CompressResponse(BaseModel):
    """Result of POST /api/compress."""

    original: str
    compressed: str
    resolved_content_type: str = "prompt"
    metrics: CompressionMetrics
    cache_violations: List[CacheViolation] = Field(default_factory=list)
    stages_applied: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    is_lossy: bool = False
    is_executable_schema: Optional[bool] = None
    cache_prefix_lines_scanned: int = 0


class RewriteRequest(BaseModel):
    """Payload for POST /api/rewrite."""

    content: str = Field(..., description="Verbose narrative prompt to convert")
    max_output_tokens: int = Field(default=300, ge=50, le=2000)
    style: Literal["pipe_delimited", "bullet", "minimal"] = "pipe_delimited"
    pricing_model: str = Field(default="gpt-4o", max_length=64)
    custom_price_per_million: Optional[float] = Field(default=None, ge=0.0, le=500.0)
    record_telemetry: bool = Field(default=True)


class RewriteResponse(BaseModel):
    """Result of POST /api/rewrite."""

    original: str
    rewritten: str
    metrics: CompressionMetrics
    gemini_model_used: str
    was_fallback: bool = False
    fallback_reason: Optional[str] = None
    rewrite_estimated_cost_usd: float = 0.0


class CacheRelocationRequest(BaseModel):
    """Payload for POST /api/cache-audit/preview-relocation."""

    content: str = Field(..., description="Prompt text to preview cache suffix relocation on")
    prefix_ratio: float = Field(default=0.2, ge=0.05, le=1.0)


class CacheRelocationResponse(BaseModel):
    """Preview response showing proposed suffix relocation without mutating saved state."""

    original: str
    relocated: str
    violations: List[CacheViolation] = Field(default_factory=list)
    relocated_line_count: int = 0


class TemplateCreate(BaseModel):
    """Payload to create a saved prompt template."""

    name: str = Field(..., min_length=1, max_length=100)
    content: str = Field(..., min_length=1)
    content_type: TemplateContentType = "prompt"
    tags: List[str] = Field(default_factory=list, max_length=20)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Template name cannot be blank")
        return cleaned

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, v: List[str]) -> List[str]:
        cleaned: List[str] = []
        for tag in v[:20]:
            t = str(tag).strip()[:32]
            if t and t not in cleaned:
                cleaned.append(t)
        return cleaned


class TemplateUpdate(BaseModel):
    """Payload to update an existing saved prompt template."""

    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    content: Optional[str] = Field(default=None, min_length=1)
    content_type: Optional[TemplateContentType] = None
    tags: Optional[List[str]] = Field(default=None, max_length=20)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Template name cannot be blank")
        return cleaned

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        cleaned: List[str] = []
        for tag in v[:20]:
            t = str(tag).strip()[:32]
            if t and t not in cleaned:
                cleaned.append(t)
        return cleaned


class TemplateResponse(BaseModel):
    """Saved template schema."""

    id: str
    name: str
    content: str
    content_type: str
    tags: List[str]
    created_at: str
    updated_at: str


class TemplateList(BaseModel):
    """List of templates."""

    templates: List[TemplateResponse]
    total: int


class FixtureResponse(BaseModel):
    """Sample demo fixture for one-click UI switcher."""

    id: str
    name: str
    description: str
    content: str
    content_type: TemplateContentType


class ErrorResponse(BaseModel):
    """Standardized error payload returned by the API."""

    error_code: str
    detail: str
    request_id: Optional[str] = None
    extra: Optional[Dict[str, Any]] = None
