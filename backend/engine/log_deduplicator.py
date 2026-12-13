"""Stage 1: Deterministic Log Deduplicator.

Single-pass O(N) sliding-window log deduplication with normalized line signatures,
heuristic error-trace preservation, multiline stack-frame retention, and preceding
k-line context buffering via collections.deque(maxlen=k).
"""

from __future__ import annotations

from collections import deque
import hashlib
import re
from typing import List, NamedTuple, Optional

# Regular expressions for stripping volatile components before hashing line signatures
_RE_ISO_TIMESTAMP = re.compile(
    r"\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b"
)
_RE_CLOCK_TIME = re.compile(r"\b\d{2}:\d{2}:\d{2}(?:\.\d+)?\b")
_RE_BRACKET_DATE = re.compile(r"\[\d{2}/[A-Za-z]{3}/\d{4}[: ]\d{2}:\d{2}:\d{2}[^\]]*\]")
_RE_HEX_ADDRESS = re.compile(r"\b0x[0-9a-fA-F]+\b")
_RE_PID = re.compile(r"\b(?:pid|PID|process)[=:\s]*\d+\b", re.IGNORECASE)
_RE_UUID = re.compile(
    r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b"
)

# Heuristic patterns indicating critical error lines that must never be collapsed
_RE_ERROR_HEURISTIC = re.compile(
    r"(?:\b(?:ERROR|FAIL|FAILED|FATAL|CRITICAL|Exception|Traceback)\b|"
    r"(?:exit(?:ed)? with (?:code|status) [1-9]\d*)|"
    r"(?:command failed with exit code)|"
    r"(?:npm ERR!|ELIFECYCLE))",
    re.IGNORECASE,
)

# Lines reporting zero errors/failures (avoid false-positive error classification)
_RE_ZERO_ERROR_SUMMARY = re.compile(
    r"(?:\b(?:0|no|zero)\s+(?:errors?|failures?|failed|fatal)\b|"
    r"\b(?:errors?|failures?|failed|error_count|fail_count)\s*[:=]\s*0\b)",
    re.IGNORECASE,
)
_RE_DEFINITE_ERROR = re.compile(
    r"(?:\b(?:Traceback|Exception|FATAL|CRITICAL)\b|"
    r"(?:exit(?:ed)? with (?:code|status) [1-9]\d*)|"
    r"(?:npm ERR!|ELIFECYCLE))",
    re.IGNORECASE,
)

# Stack trace continuation lines (Python, Node/JS, Java/Go, Rust/C caret lines)
_RE_STACK_CONTINUATION = re.compile(
    r"^(?:\s+(?:at\s+|File\s+[\"']|raise\s+|Caused by:|Suppressed:|\.\.\.\s*\d+\s+more|[\^~|]+)|"
    r"\s{2,}(?:in\s+\S+|line\s+\d+|[\w$.]+\(.*\)))"
)


class DeduplicationResult(NamedTuple):
    text: str
    original_lines: int
    compressed_lines: int
    reduction_pct: float


def normalize_line(line: str) -> str:
    """Strip volatile tokens (timestamps, memory addresses, PIDs, UUIDs) from a log line."""
    cleaned = _RE_ISO_TIMESTAMP.sub("<TIMESTAMP>", line)
    cleaned = _RE_BRACKET_DATE.sub("<TIMESTAMP>", cleaned)
    cleaned = _RE_CLOCK_TIME.sub("<TIME>", cleaned)
    cleaned = _RE_HEX_ADDRESS.sub("<HEX_ADDR>", cleaned)
    cleaned = _RE_PID.sub("<PID>", cleaned)
    cleaned = _RE_UUID.sub("<UUID>", cleaned)
    return cleaned.strip()


def compute_line_signature(line: str) -> str:
    """Compute an MD5 hash signature of the normalized line content."""
    normalized = normalize_line(line)
    return hashlib.md5(normalized.encode("utf-8", errors="replace")).hexdigest()


def is_error_line(line: str) -> bool:
    """Check if the line matches any critical error heuristic without false-positive zero summaries."""
    if not _RE_ERROR_HEURISTIC.search(line):
        return False
    if _RE_ZERO_ERROR_SUMMARY.search(line) and not _RE_DEFINITE_ERROR.search(line):
        return False
    return True


def is_stack_continuation(line: str) -> bool:
    """Check if a line looks like an indented stack trace frame or pointer."""
    return bool(_RE_STACK_CONTINUATION.match(line))


def deduplicate_log(
    raw_log: str,
    context_lines: int = 3,
    preserve_error_context: bool = True,
) -> DeduplicationResult:
    """Deduplicate repetitive build log lines while preserving error stack traces.

    Algorithm:
    - O(N) single-pass sliding window.
    - Normalizes mixed CRLF/LF newlines and volatile tokens before hashing signatures.
    - Consecutive lines with identical signatures collapse into a counter marker:
      `  [previous line repeated N times]`.
    - Error lines (Traceback, Exception, FAIL, etc.) and their multiline stack frames
      bypass collapse entirely, and up to `k` suppressed preceding context lines from
      `collections.deque(maxlen=k)` are restored before the error boundary.
    """
    if not raw_log:
        return DeduplicationResult(
            text="", original_lines=0, compressed_lines=0, reduction_pct=0.0
        )

    normalized_input = raw_log.replace("\r\n", "\n").replace("\r", "\n")
    lines = normalized_input.split("\n")
    # Preserve trailing-newline semantics without inventing a phantom blank line
    if lines and lines[-1] == "" and normalized_input.endswith("\n"):
        lines = lines[:-1]

    total_original = len(lines)
    if total_original <= 1:
        return DeduplicationResult(
            text=normalized_input,
            original_lines=total_original,
            compressed_lines=total_original,
            reduction_pct=0.0,
        )

    output: List[str] = []
    safe_k = max(0, context_lines) if preserve_error_context else 0
    context_buffer: deque[str] = deque(maxlen=max(1, safe_k)) if safe_k > 0 else deque(maxlen=1)

    current_sig: Optional[str] = None
    repeat_count: int = 0
    pending_first_line: Optional[str] = None
    in_stack_trace: bool = False

    def flush_repeat_window(restore_tail_count: int = 0) -> None:
        """Emit any active repeating line sequence, optionally restoring trailing context lines."""
        nonlocal current_sig, repeat_count, pending_first_line
        if pending_first_line is not None:
            output.append(pending_first_line)
            suppressed_count = max(0, repeat_count - 1)
            restore_n = min(restore_tail_count, suppressed_count)
            remaining_repeats = suppressed_count - restore_n
            if remaining_repeats > 0:
                output.append(f"  [previous line repeated {remaining_repeats} times]")
            if restore_n > 0:
                tail_lines = list(context_buffer)[-restore_n:]
                output.extend(tail_lines)
        current_sig = None
        repeat_count = 0
        pending_first_line = None

    for line in lines:
        error_hit = preserve_error_context and is_error_line(line)
        stack_hit = preserve_error_context and in_stack_trace and is_stack_continuation(line)

        if error_hit or stack_hit:
            # Flush pending repeating run; restore up to safe_k trailing suppressed lines on fresh error
            flush_repeat_window(restore_tail_count=safe_k if (error_hit and not in_stack_trace) else 0)
            output.append(line)
            if safe_k > 0:
                context_buffer.clear()
            in_stack_trace = True
            continue

        in_stack_trace = False
        sig = compute_line_signature(line)
        if sig == current_sig:
            repeat_count += 1
        else:
            flush_repeat_window(restore_tail_count=0)
            current_sig = sig
            repeat_count = 1
            pending_first_line = line

        if safe_k > 0:
            context_buffer.append(line)

    flush_repeat_window(restore_tail_count=0)

    compressed_text = "\n".join(output)
    total_compressed = len(output)
    reduction = (
        ((total_original - total_compressed) / total_original * 100.0)
        if total_original > 0
        else 0.0
    )

    return DeduplicationResult(
        text=compressed_text,
        original_lines=total_original,
        compressed_lines=total_compressed,
        reduction_pct=round(reduction, 2),
    )
