"""Stage 4: KV-Cache Prefix Auditor.

Scans the prompt prefix window for volatile variables (timestamps, UUIDs, session IDs,
runtime clock expressions) that can disrupt prefix-based KV-cache reuse across turns.
Provides exact line/column coordinates, severity, category, technical explanation, and
non-destructive suffix relocation preview helpers.
"""

from __future__ import annotations

import re
from typing import List, Literal, NamedTuple, Set, Tuple

SeverityLevel = Literal["high", "medium", "low"]

# (pattern_name, compiled_regex, severity, category, explanation, suggestion)
CACHE_VIOLATION_PATTERNS: List[Tuple[str, re.Pattern, SeverityLevel, str, str, str]] = [
    (
        "iso_timestamp",
        re.compile(r"\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?\b"),
        "high",
        "Dynamic Timestamp",
        "Time-varying timestamps in the prefix alter token boundaries on every run, preventing prefix cache matching.",
        "Move the timestamp into the user message or prompt suffix after all static instructions.",
    ),
    (
        "uuid_v4",
        re.compile(r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b"),
        "high",
        "Random Identifier",
        "Unique UUIDs inside the prompt prefix prevent prefix sharing across requests or sessions.",
        "Move session or correlation UUIDs to the prompt suffix or pass them in request metadata.",
    ),
    (
        "unix_epoch",
        re.compile(r"\b1[6-9]\d{8}(?:\d{3})?\b"),
        "high",
        "Dynamic Timestamp",
        "Epoch timestamps mutate continuously and break static prefix byte/token alignment.",
        "Relocate epoch timestamps to the end of the prompt.",
    ),
    (
        "session_or_request_id",
        re.compile(
            r"\b(?:session[\s_-]?id|req(?:uest)?[\s_-]?id|trace[\s_-]?id)[=:\s]+['\"]?([A-Za-z0-9_-]{8,})['\"]?",
            re.IGNORECASE,
        ),
        "high",
        "Session Token",
        "Per-request trace or session identifiers early in the prompt fragment prefix cache keys.",
        "Place session or request identifiers after the reusable system instructions.",
    ),
    (
        "dynamic_clock_call",
        re.compile(r"\b(?:datetime\.now\(\)|Date\.now\(\)|time\.time\(\)|new Date\(\))"),
        "high",
        "Runtime Clock Call",
        "Unevaluated or interpolated runtime clock calls indicate non-deterministic prefix generation.",
        "Remove live clock expressions from static instructions or evaluate them in the suffix.",
    ),
]

_RE_DATE_ONLY = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class CacheViolation(NamedTuple):
    line_number: int
    column: int
    matched_text: str
    pattern_name: str
    suggestion: str
    severity: SeverityLevel = "high"
    category: str = "Volatile Token"
    explanation: str = ""


class AuditResult(NamedTuple):
    violations: List[CacheViolation]
    prefix_lines_scanned: int
    total_lines: int
    is_cache_friendly: bool


def audit_cache_prefix(
    prompt: str,
    prefix_ratio: float = 0.2,
    max_prefix_lines: int = 50,
) -> AuditResult:
    """Audit prompt prefix for volatile tokens that may disrupt KV-cache reuse."""
    if not prompt or not prompt.strip():
        return AuditResult(
            violations=[],
            prefix_lines_scanned=0,
            total_lines=0,
            is_cache_friendly=True,
        )

    lines = prompt.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    total_lines = len(lines)

    calculated_lines = int(total_lines * prefix_ratio)
    prefix_line_count = min(max(calculated_lines, min(5, total_lines)), max_prefix_lines)

    violations: List[CacheViolation] = []

    for line_idx in range(prefix_line_count):
        line = lines[line_idx]
        line_num = line_idx + 1

        for pattern_name, regex, base_severity, category, explanation, suggestion in CACHE_VIOLATION_PATTERNS:
            for match in regex.finditer(line):
                matched_text = match.group(0)
                severity: SeverityLevel = (
                    "medium"
                    if pattern_name == "iso_timestamp" and _RE_DATE_ONLY.match(matched_text)
                    else base_severity
                )
                violations.append(
                    CacheViolation(
                        line_number=line_num,
                        column=match.start() + 1,
                        matched_text=matched_text,
                        pattern_name=pattern_name,
                        suggestion=suggestion,
                        severity=severity,
                        category=category,
                        explanation=explanation,
                    )
                )

    return AuditResult(
        violations=violations,
        prefix_lines_scanned=prefix_line_count,
        total_lines=total_lines,
        is_cache_friendly=len(violations) == 0,
    )


def preview_cache_relocation(
    prompt: str,
    prefix_ratio: float = 0.2,
) -> Tuple[str, List[CacheViolation], int]:
    """Build a non-destructive preview moving prefix lines with volatile tokens to a suffix block."""
    audit = audit_cache_prefix(prompt, prefix_ratio=prefix_ratio)
    if not audit.violations:
        return prompt, [], 0

    bad_line_indices: Set[int] = {v.line_number - 1 for v in audit.violations}
    lines = prompt.replace("\r\n", "\n").replace("\r", "\n").split("\n")

    static_prefix: List[str] = []
    relocated: List[str] = []

    for idx, line in enumerate(lines):
        if idx in bad_line_indices:
            relocated.append(line)
        else:
            static_prefix.append(line)

    if not relocated:
        return prompt, audit.violations, 0

    static_body = "\n".join(static_prefix).strip()
    suffix_block = "\n".join(relocated)
    relocated_prompt = (
        f"{static_body}\n\n"
        "# --- Runtime Context (Relocated Suffix) ---\n"
        f"{suffix_block}"
    ) if static_body else suffix_block

    return relocated_prompt, audit.violations, len(relocated)
