"""Reproducible benchmark script for PromptDiet deterministic compression stages."""

from __future__ import annotations

import os
import platform
import statistics
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from engine import execute_compression_pipeline
from engine.prompt_rewriter import _deterministic_offline_rewrite
from engine.tokenizer import count_tokens_detailed


FIXTURES_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "fixtures"))


def _time_run(fn, iterations: int = 10):
    durations_ms = []
    last_res = None
    for _ in range(iterations):
        t0 = time.perf_counter()
        last_res = fn()
        durations_ms.append((time.perf_counter() - t0) * 1000.0)
    return last_res, round(statistics.median(durations_ms), 3), round(min(durations_ms), 3)


def main() -> None:
    with open(os.path.join(FIXTURES_DIR, "build_log_400_lines.txt"), "r", encoding="utf-8") as f:
        build_log = f.read()
    with open(os.path.join(FIXTURES_DIR, "mcp_schema_50_tools.json"), "r", encoding="utf-8") as f:
        mcp_json = f.read()
    with open(os.path.join(FIXTURES_DIR, "system_prompt_800_words.txt"), "r", encoding="utf-8") as f:
        sys_prompt = f.read()

    synthetic_5k_repeated = "\n".join(
        [f"2026-12-13 10:00:{i % 60:02d} INFO [0x{i:04x}] [pid={4000 + (i % 3)}] Compiling chunk_core.ts" for i in range(5000)]
        + ["2026-12-13 10:05:00 ERROR Traceback (most recent call last):", "    at compile (bundler.ts:42:9)"]
    )
    synthetic_5k_unique = "\n".join(
        [f"2026-12-13 10:00:{i % 60:02d} INFO [0x{i:04x}] Compiling chunk_{i % 2}.ts" for i in range(5000)]
    )

    tok_info = count_tokens_detailed("benchmark")
    print(f"Environment: Python {platform.python_version()} | {platform.system()} {platform.machine()}")
    print(f"Tokenizer:   {tok_info.tokenizer_used} (exact={tok_info.is_exact})")
    print("-" * 86)

    cases = [
        ("Build Log (400 lines)", lambda: execute_compression_pipeline(build_log, content_type="log", strategy="balanced")),
        ("Build Log (5k repeated lines)", lambda: execute_compression_pipeline(synthetic_5k_repeated, content_type="log", strategy="balanced")),
        ("Build Log (5k alternating lines)", lambda: execute_compression_pipeline(synthetic_5k_unique, content_type="log", strategy="balanced")),
        ("MCP Schema 50 tools (Safe)", lambda: execute_compression_pipeline(mcp_json, content_type="json", strategy="safe")),
        ("MCP Schema 50 tools (Balanced)", lambda: execute_compression_pipeline(mcp_json, content_type="json", strategy="balanced")),
        ("MCP Schema 50 tools (Aggressive)", lambda: execute_compression_pipeline(mcp_json, content_type="json", strategy="aggressive")),
        ("System Prompt Cache Audit", lambda: execute_compression_pipeline(sys_prompt, content_type="prompt", strategy="balanced")),
    ]

    for label, fn in cases:
        res, med_ms, min_ms = _time_run(fn, iterations=10)
        print(
            f"{label:<36} | "
            f"{len(res.original.encode('utf-8')):>6} B -> {len(res.compressed.encode('utf-8')):>6} B | "
            f"{res.metrics.original_tokens:>6} -> {res.metrics.compressed_tokens:>6} tok "
            f"({res.metrics.reduction_pct:>6.2f}%) | "
            f"median {med_ms:>6.2f} ms (min {min_ms:.2f} ms) | "
            f"violations={len(res.cache_violations)}"
        )

    # Offline prompt rewriter benchmark
    rw_text, med_rw_ms, _ = _time_run(lambda: _deterministic_offline_rewrite(sys_prompt, style="pipe_delimited"), iterations=10)
    orig_t = count_tokens_detailed(sys_prompt).count
    rw_t = count_tokens_detailed(rw_text).count
    rw_pct = round(((orig_t - rw_t) / orig_t) * 100.0, 2) if orig_t else 0.0
    print(
        f"{'Prompt Offline Rewriter':<36} | "
        f"{len(sys_prompt.encode('utf-8')):>6} B -> {len(rw_text.encode('utf-8')):>6} B | "
        f"{orig_t:>6} -> {rw_t:>6} tok ({rw_pct:>6.2f}%) | "
        f"median {med_rw_ms:>6.2f} ms"
    )


if __name__ == "__main__":
    main()
