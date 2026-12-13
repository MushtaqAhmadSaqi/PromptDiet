"""Token counting, estimation, and cost telemetry.

Uses tiktoken for OpenAI BPE token counts when locally cached/available, and falls back
to a deterministic regex BPE-approximate tokenizer when offline without cached vocab blobs.
Never clamps negative token savings to zero and labels exact vs estimated counts explicitly.
"""

from __future__ import annotations

import os
import re
import tempfile
from typing import Dict, NamedTuple, Optional

try:
    import tiktoken

    _TIKTOKEN_AVAILABLE = True
except ImportError:
    _TIKTOKEN_AVAILABLE = False

# Reference input pricing ($ per 1,000,000 input tokens)
PRICING_PER_MILLION: Dict[str, float] = {
    "gpt-4o": 2.50,
    "gpt-4o-mini": 0.15,
    "claude-sonnet-4": 3.00,
    "claude-3-5-sonnet": 3.00,
    "gemini-2.5-pro": 1.25,
    "gemini-2.5-flash": 0.15,
    "gemini-2.5-flash-lite": 0.10,
    "gemini-2.0-flash": 0.10,
    "deepseek-v3": 0.27,
}

_ENCODING_CACHE: Dict[str, Optional[object]] = {}
_FALLBACK_TOKEN_PATTERN = re.compile(r"\w+|[^\w\s]+|\s+", re.UNICODE)

# Known tiktoken sha1 cache hashes for local offline detection
_KNOWN_TIKTOKEN_HASHES = {
    "cl100k_base": "223921b76ee99bde995b7ff738513eef100fb51d18c93597a113bcffe865b2a7",
    "o200k_base": "446a9538cb6c34c63b3bc600f5472f29d1893f4c69409e3e6f2b3f199f2b12e4",
}


class TokenCountResult(NamedTuple):
    count: int
    tokenizer_used: str
    is_exact: bool


class TokenMetrics(NamedTuple):
    original_tokens: int
    compressed_tokens: int
    tokens_saved: int
    reduction_pct: float
    cost_saved_usd: float
    gemini_estimate: int
    tokenizer_used: str = "regex-bpe-estimate"
    is_exact_token_count: bool = False
    pricing_model: str = "gpt-4o"
    price_per_million_usd: float = 2.50


def _is_tiktoken_cached(encoding_name: str = "cl100k_base") -> bool:
    """Check if tiktoken BPE files are cached locally without triggering network calls."""
    cache_dirs = [
        os.environ.get("TIKTOKEN_CACHE_DIR", ""),
        os.path.join(tempfile.gettempdir(), "data-gym-cache"),
        tempfile.gettempdir(),
    ]
    target_hash = _KNOWN_TIKTOKEN_HASHES.get(encoding_name, "")
    for cdir in cache_dirs:
        if cdir and os.path.isdir(cdir):
            try:
                for fname in os.listdir(cdir):
                    if (target_hash and target_hash in fname) or encoding_name.split("_")[0] in fname:
                        return True
            except OSError:
                continue
    return False


def _get_encoding(encoding_name: str = "cl100k_base"):
    if not _TIKTOKEN_AVAILABLE:
        return None
    if encoding_name in _ENCODING_CACHE:
        return _ENCODING_CACHE[encoding_name]

    # Only load tiktoken if cached locally so offline/sandboxed runs never hang on DNS/HTTPS
    if not _is_tiktoken_cached(encoding_name):
        _ENCODING_CACHE[encoding_name] = None
        return None

    try:
        enc = tiktoken.get_encoding(encoding_name)
        _ENCODING_CACHE[encoding_name] = enc
        return enc
    except Exception:
        _ENCODING_CACHE[encoding_name] = None
        return None


def count_tokens_detailed(text: str, encoding_name: str = "cl100k_base") -> TokenCountResult:
    """Count tokens and return whether an exact BPE tokenizer or fallback heuristic was used."""
    if not text:
        return TokenCountResult(count=0, tokenizer_used=encoding_name, is_exact=True)

    enc = _get_encoding(encoding_name)
    if enc is not None:
        try:
            count = len(enc.encode(text, disallowed_special=()))
            return TokenCountResult(
                count=count,
                tokenizer_used=f"tiktoken ({encoding_name})",
                is_exact=True,
            )
        except Exception:
            pass

    tokens = _FALLBACK_TOKEN_PATTERN.findall(text)
    count = len(tokens) if tokens else max(1, len(text) // 4)
    return TokenCountResult(
        count=count,
        tokenizer_used="regex-bpe-estimate",
        is_exact=False,
    )


def count_tokens(text: str, encoding_name: str = "cl100k_base") -> int:
    """Calculate token count using cached tiktoken when available, else regex BPE estimate."""
    return count_tokens_detailed(text, encoding_name=encoding_name).count


def estimate_gemini_tokens(text: str) -> int:
    """Heuristic token estimation for Google Gemini models (~4 chars per token)."""
    if not text:
        return 0
    return max(1, round(len(text) / 4.0))


def resolve_price_per_million(
    model: str = "gpt-4o",
    custom_price_per_million: Optional[float] = None,
) -> float:
    """Return effective USD price per 1,000,000 input tokens."""
    if custom_price_per_million is not None and custom_price_per_million >= 0:
        return float(custom_price_per_million)
    return float(PRICING_PER_MILLION.get(model, 2.50))


def calculate_cost_savings(
    tokens_saved: int,
    model: str = "gpt-4o",
    custom_price_per_million: Optional[float] = None,
) -> float:
    """Calculate signed hypothetical dollar delta based on token change.

    Positive values represent estimated savings; negative values represent added cost
    if optimization increased token count; zero returns 0.0.
    """
    if tokens_saved == 0:
        return 0.0

    rate_per_million = resolve_price_per_million(
        model=model, custom_price_per_million=custom_price_per_million
    )
    savings = (tokens_saved / 1_000_000.0) * rate_per_million
    return round(savings, 6)


def compute_token_metrics(
    original_text: str,
    compressed_text: str,
    model: str = "gpt-4o",
    custom_price_per_million: Optional[float] = None,
) -> TokenMetrics:
    """Compute signed token metrics and hypothetical savings between original and compressed text."""
    orig_detail = count_tokens_detailed(original_text)
    comp_detail = count_tokens_detailed(compressed_text)

    orig_tokens = orig_detail.count
    comp_tokens = comp_detail.count
    tokens_saved = orig_tokens - comp_tokens

    reduction = (
        ((orig_tokens - comp_tokens) / orig_tokens * 100.0)
        if orig_tokens > 0
        else 0.0
    )

    rate = resolve_price_per_million(
        model=model, custom_price_per_million=custom_price_per_million
    )
    cost_saved = calculate_cost_savings(
        tokens_saved, model=model, custom_price_per_million=rate
    )
    gemini_est = estimate_gemini_tokens(compressed_text)

    # Exact only if both sides used exact tiktoken encoding
    is_exact = orig_detail.is_exact and comp_detail.is_exact
    tokenizer_used = (
        orig_detail.tokenizer_used if orig_text_present(original_text, orig_detail) else comp_detail.tokenizer_used
    )

    return TokenMetrics(
        original_tokens=orig_tokens,
        compressed_tokens=comp_tokens,
        tokens_saved=tokens_saved,
        reduction_pct=round(reduction, 2),
        cost_saved_usd=cost_saved,
        gemini_estimate=gemini_est,
        tokenizer_used=tokenizer_used,
        is_exact_token_count=is_exact,
        pricing_model=model,
        price_per_million_usd=rate,
    )


def orig_text_present(text: str, detail: TokenCountResult) -> bool:
    return bool(text) and detail.tokenizer_used != ""
