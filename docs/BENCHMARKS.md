# PromptDiet Reproducible Benchmarks

## Test Environment
- **Hardware / OS:** Darwin `x86_64`
- **Python:** `3.9.6` (`backend/.venv`)
- **Tokenizer:** `regex-bpe-estimate` (`is_exact_token_count=False`; offline sandbox without cached tiktoken BPE blobs)
- **Methodology:** 10 consecutive executions per case via `backend/.venv/bin/python backend/scripts/benchmark.py`; reported latencies are medians (`time.perf_counter()`).

## Results

| Benchmark Case | Original Size | Compressed Size | Original Tokens | Compressed Tokens | Token Reduction | Median Latency | Findings |
|---|---:|---:|---:|---:|---:|---:|---:|
| Build Log (`build_log_400_lines.txt`) | 50,743 B | 988 B | 21,786 | 403 | 98.15% | 19.10 ms | 0 |
| Build Log (5,002 lines repeated, synthetic) | 345,093 B | 407 B | 150,039 | 171 | 99.89% | 132.88 ms | 0 |
| Build Log (5,000 lines alternating, synthetic) | 274,999 B | 274,999 B | 119,999 | 119,999 | 0.00% | 136.33 ms | 0 |
| MCP Schema 50 tools (`safe` strategy) | 34,108 B | 21,280 B | 8,647 | 4,619 | 46.58% | 3.85 ms | 0 |
| MCP Schema 50 tools (`balanced` strategy) | 34,108 B | 15,586 B | 8,647 | 3,277 | 62.10% | 4.00 ms | 0 |
| MCP Schema 50 tools (`aggressive` strategy) | 34,108 B | 8,496 B | 8,647 | 1,637 | 81.07% | 3.74 ms | 0 |
| System Prompt (`system_prompt_800_words.txt`, audit) | 4,175 B | 4,175 B | 1,349 | 1,349 | 0.00% | 0.62 ms | 4 |
| System Prompt (Offline deterministic rewriter) | 4,175 B | 3,907 B | 1,349 | 1,281 | 5.04% | 0.94 ms | — |

## Notes
- In `safe` mode on `mcp_schema_50_tools.json`, 100% of `$schema`, `examples`, `x-*`, tool entries, and parameter descriptions remain intact while whitespace minification alone cuts 46.58% of estimated tokens.
- Reproducing locally: run `backend/.venv/bin/python backend/scripts/benchmark.py`.
