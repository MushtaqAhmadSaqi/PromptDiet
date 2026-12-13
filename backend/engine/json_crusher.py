"""Stage 2: JSON & MCP Schema Crusher.

Distinguishes between:
- Safe mode: 100% lossless JSON whitespace minification (executable schema preserved).
- Balanced mode: minification + removal of non-executable boilerplate ($schema, examples, x-*).
- Aggressive mode: lossy compression (array schema deduplication with __repeated + nested descriptions).
- Custom mode: caller-controlled toggles.
"""

from __future__ import annotations

import json
from typing import Any, List, Literal, NamedTuple, Optional, Set

DEFAULT_STRIP_KEYS: Set[str] = {
    "$schema",
    "examples",
    "example",
    "x-readme-ref",
    "x-internal",
    "x-docs-url",
}

StrategyType = Literal["safe", "balanced", "aggressive", "custom"]


class JsonCrushResult(NamedTuple):
    text: str
    original_bytes: int
    compressed_bytes: int
    reduction_pct: float
    is_valid: bool
    is_lossy: bool = False
    is_executable_schema: bool = True
    warnings: List[str] = []


def _strip_boilerplate(
    node: Any,
    strip_keys: Set[str],
    strip_nested_descriptions: bool = False,
    depth: int = 0,
) -> Any:
    """Recursively strip non-functional boilerplate keys and optional nested descriptions."""
    if isinstance(node, dict):
        cleaned = {}
        for k, v in node.items():
            if k in strip_keys or k.startswith("x-"):
                continue
            if strip_nested_descriptions and k == "description" and depth >= 2:
                continue
            cleaned[k] = _strip_boilerplate(
                v,
                strip_keys,
                strip_nested_descriptions=strip_nested_descriptions,
                depth=depth + 1,
            )
        return cleaned
    if isinstance(node, list):
        return [
            _strip_boilerplate(
                item,
                strip_keys,
                strip_nested_descriptions=strip_nested_descriptions,
                depth=depth + 1,
            )
            for item in node
        ]
    return node


def _deduplicate_array_schemas(node: Any) -> Any:
    """Collapse consecutive identical array items with repetition annotations (lossy)."""
    if isinstance(node, list):
        processed_list = [_deduplicate_array_schemas(item) for item in node]
        if not processed_list:
            return []

        collapsed: List[Any] = []
        i = 0
        n = len(processed_list)
        while i < n:
            item = processed_list[i]
            count = 1
            while i + 1 < n and processed_list[i + 1] == item:
                count += 1
                i += 1

            if count > 1 and isinstance(item, dict):
                annotated = dict(item)
                annotated["__repeated"] = count
                collapsed.append(annotated)
            elif count > 1:
                collapsed.append(item)
                collapsed.append(f"[repeated {count - 1} more times]")
            else:
                collapsed.append(item)
            i += 1
        return collapsed

    if isinstance(node, dict):
        return {k: _deduplicate_array_schemas(v) for k, v in node.items()}

    return node


def crush_json(
    raw_json: str,
    strip_boilerplate_keys: bool = True,
    dedup_arrays: bool = True,
    strip_descriptions: bool = False,
    custom_strip_keys: Optional[Set[str]] = None,
    strategy: Optional[StrategyType] = None,
) -> JsonCrushResult:
    """Compress a JSON or MCP tool schema payload according to the selected strategy.

    When `strategy` is passed explicitly:
    - `safe`: lossless whitespace minification only.
    - `balanced`: strips $schema / examples / x-* metadata while keeping arrays and descriptions intact.
    - `aggressive`: also collapses consecutive identical array items and strips nested descriptions (lossy).
    - `custom`: obeys the explicit boolean parameters.
    """
    if not raw_json or not raw_json.strip():
        return JsonCrushResult(
            text="{}",
            original_bytes=len(raw_json.encode("utf-8")),
            compressed_bytes=2,
            reduction_pct=0.0,
            is_valid=True,
            is_lossy=False,
            is_executable_schema=True,
            warnings=[],
        )

    if strategy == "safe":
        effective_strip = False
        effective_dedup = False
        effective_strip_desc = False
    elif strategy == "balanced":
        effective_strip = True
        effective_dedup = False
        effective_strip_desc = False
    elif strategy == "aggressive":
        effective_strip = True
        effective_dedup = True
        effective_strip_desc = True
    else:
        effective_strip = strip_boilerplate_keys
        effective_dedup = dedup_arrays
        effective_strip_desc = strip_descriptions

    original_bytes = len(raw_json.encode("utf-8"))

    try:
        parsed = json.loads(raw_json)
    except (json.JSONDecodeError, RecursionError) as exc:
        if isinstance(exc, json.JSONDecodeError):
            raise ValueError(
                f"Invalid JSON input: {exc.msg} at line {exc.lineno} column {exc.colno}"
            ) from exc
        raise ValueError("Invalid JSON input: nesting depth exceeds parser limit") from exc

    warnings: List[str] = []
    data = parsed

    try:
        if effective_strip or effective_strip_desc:
            keys_to_strip = set(DEFAULT_STRIP_KEYS) if effective_strip else set()
            if custom_strip_keys:
                keys_to_strip.update(custom_strip_keys)
            data = _strip_boilerplate(
                data,
                keys_to_strip,
                strip_nested_descriptions=effective_strip_desc,
            )

        if effective_dedup:
            data = _deduplicate_array_schemas(data)
    except RecursionError as exc:
        raise ValueError("JSON nesting depth exceeds maximum supported depth") from exc

    compressed_text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    # Verify structural JSON integrity post-compression
    json.loads(compressed_text)

    is_lossy = effective_strip or effective_dedup or effective_strip_desc
    is_executable = not effective_dedup

    if effective_strip:
        warnings.append(
            "Boilerplate metadata ($schema, examples, x-* extensions) stripped."
        )
    if effective_strip_desc:
        warnings.append(
            "Nested parameter descriptions removed; verify tool parameter clarity before deployment."
        )
    if effective_dedup:
        warnings.append(
            "Non-executable lossy output: repeated array items were collapsed with __repeated annotations."
        )

    compressed_bytes = len(compressed_text.encode("utf-8"))
    reduction = (
        ((original_bytes - compressed_bytes) / original_bytes * 100.0)
        if original_bytes > 0
        else 0.0
    )

    return JsonCrushResult(
        text=compressed_text,
        original_bytes=original_bytes,
        compressed_bytes=compressed_bytes,
        reduction_pct=round(reduction, 2),
        is_valid=True,
        is_lossy=is_lossy,
        is_executable_schema=is_executable,
        warnings=warnings,
    )
