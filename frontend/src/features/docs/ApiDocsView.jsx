import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import Badge from '../../components/ui/Badge';

const ENDPOINTS = [
  {
    method: 'GET',
    path: '/api/health',
    summary: 'Service health, storage backend, tokenizer mode, and Gemini key status.',
    curl: 'curl -s http://localhost:7860/api/health',
    sample: `{
  "status": "healthy",
  "service": "PromptDiet",
  "version": "0.3.0",
  "gemini_configured": false,
  "storage_mode": "sqlite",
  "tokenizer_mode": "tiktoken (cl100k_base)"
}`,
  },
  {
    method: 'POST',
    path: '/api/compress',
    summary: 'Execute deterministic compression (Stage 1 Log Dedup, Stage 2 JSON/MCP, Stage 4 Cache Audit).',
    curl: `curl -s -X POST http://localhost:7860/api/compress \\
  -H "Content-Type: application/json" \\
  -d '{"content":"{\\"$schema\\":\\"x\\",\\"name\\":\\"ping\\"}","content_type":"json","strategy":"safe"}'`,
    sample: `{
  "compressed": "{\\"$schema\\":\\"x\\",\\"name\\":\\"ping\\"}",
  "resolved_content_type": "json",
  "is_lossy": false,
  "is_executable_schema": true,
  "metrics": { "original_tokens": 14, "compressed_tokens": 10, "tokens_saved": 4, "token_reduction_pct": 28.57 }
}`,
  },
  {
    method: 'POST',
    path: '/api/rewrite',
    summary: 'Explicitly invoke Stage 3 declarative prompt rewriting (Google Gemini or local deterministic fallback).',
    curl: `curl -s -X POST http://localhost:7860/api/rewrite \\
  -H "Content-Type: application/json" \\
  -d '{"content":"Hello! Please always reply in bullet points.","style":"pipe_delimited","max_output_tokens":200}'`,
    sample: `{
  "rewritten": "Format: bullet points",
  "gemini_model_used": "gemini-2.5-flash-lite",
  "was_fallback": false,
  "rewrite_estimated_cost_usd": 0.000012
}`,
  },
  {
    method: 'POST',
    path: '/api/cache-audit/preview-relocation',
    summary: 'Generate a non-destructive suffix relocation diff preview for volatile prefix tokens.',
    curl: `curl -s -X POST http://localhost:7860/api/cache-audit/preview-relocation \\
  -H "Content-Type: application/json" \\
  -d '{"content":"Session: 123e4567-e89b-12d3-a456-426614174000\\nAlways output JSON."}'`,
    sample: `{
  "relocated_line_count": 1,
  "violations": [{ "line_number": 1, "column": 10, "pattern_name": "uuid_v4", "severity": "high" }]
}`,
  },
  {
    method: 'GET / POST / PUT / DELETE',
    path: '/api/templates',
    summary: 'Workspace-scoped CRUD for saved prompt, JSON, and log templates.',
    curl: 'curl -s http://localhost:7860/api/templates -H "X-Workspace-Id: local"',
    sample: '{ "templates": [], "total": 0 }',
  },
  {
    method: 'GET / DELETE',
    path: '/api/stats',
    summary: 'Fetch cumulative workspace telemetry or clear recorded run history.',
    curl: 'curl -s http://localhost:7860/api/stats',
    sample: '{ "total_runs": 12, "total_tokens_saved": 18420, "avg_reduction_pct": 61.4 }',
  },
];

export default function ApiDocsView({ health, engineMode }) {
  const [copiedPath, setCopiedPath] = useState(null);

  const handleCopy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPath(key);
      setTimeout(() => setCopiedPath(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-xl text-ink">REST API Reference</h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            FastAPI OpenAPI interactive docs are also served at <code>/docs</code> on your backend host.
          </p>
        </div>

        <Badge tone={engineMode === 'fastapi' ? 'success' : 'warning'}>
          {engineMode === 'fastapi'
            ? `Live · v${health?.version || '0.3.0'} · ${health?.storage_mode || 'sqlite'}`
            : 'Backend Offline (showing local reference)'}
        </Badge>
      </div>

      <div className="space-y-4">
        {ENDPOINTS.map((ep) => (
          <article
            key={ep.path}
            className="bg-surface border border-line rounded-card p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs">
                <Badge tone="accent">{ep.method}</Badge>
                <span className="font-semibold text-ink">{ep.path}</span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(ep.curl, ep.path)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-control bg-canvas-alt border border-line text-[11px] text-ink-secondary hover:text-ink"
              >
                {copiedPath === ep.path ? (
                  <Check className="w-3 h-3 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3" aria-hidden="true" />
                )}
                <span>{copiedPath === ep.path ? 'Copied' : 'Copy cURL'}</span>
              </button>
            </div>

            <p className="text-xs text-ink-secondary">{ep.summary}</p>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-[11px] font-mono">
              <pre className="p-3 rounded-btn bg-canvas-alt border border-line text-ink overflow-x-auto whitespace-pre-wrap break-all">
                {ep.curl}
              </pre>
              <pre className="p-3 rounded-btn bg-canvas-alt border border-line text-ink-secondary overflow-x-auto whitespace-pre-wrap break-all">
                {ep.sample}
              </pre>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
