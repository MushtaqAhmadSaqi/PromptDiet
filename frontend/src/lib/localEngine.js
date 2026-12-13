/**
 * Local-First Client-Side Fallback Compression Engine.
 * Synchronized with the Python FastAPI compression pipeline (Stages 1-4),
 * including Safe / Balanced / Aggressive / Custom strategies, signed negative savings,
 * multiline stack trace preservation, and enriched KV-cache prefix violations.
 */

import { calculateSignedCostDelta, resolveModelRate } from './pricing';

const RE_ISO_TIMESTAMP = /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/g;
const RE_CLOCK_TIME = /\b\d{2}:\d{2}:\d{2}(?:\.\d+)?\b/g;
const RE_BRACKET_DATE = /\[\d{2}\/[A-Za-z]{3}\/\d{4}[: ]\d{2}:\d{2}:\d{2}[^\]]*\]/g;
const RE_HEX_ADDRESS = /\b0x[0-9a-fA-F]+\b/g;
const RE_PID = /\b(?:pid|PID|process)[=:\s]*\d+\b/gi;
const RE_UUID = /\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g;

const RE_ERROR_HEURISTIC = /(?:\b(?:ERROR|FAIL|FAILED|FATAL|CRITICAL|Exception|Traceback)\b|(?:exit(?:ed)? with (?:code|status) [1-9]\d*)|(?:command failed with exit code)|(?:npm ERR!|ELIFECYCLE))/i;
const RE_ZERO_ERROR_SUMMARY = /(?:\b(?:0|no|zero)\s+(?:errors?|failures?|failed|fatal)\b|\b(?:errors?|failures?|failed|error_count|fail_count)\s*[:=]\s*0\b)/i;
const RE_DEFINITE_ERROR = /(?:\b(?:Traceback|Exception|FATAL|CRITICAL)\b|(?:exit(?:ed)? with (?:code|status) [1-9]\d*)|(?:npm ERR!|ELIFECYCLE))/i;
const RE_STACK_CONTINUATION = /^(?:\s+(?:at\s+|File\s+["']|raise\s+|Caused by:|Suppressed:|\.\.\.\s*\d+\s+more|[~^|]+)|\s{2,}(?:in\s+\S+|line\s+\d+|[\w$.]+\(.*\)))/;

const RE_TOKEN = /\w+|[^\w\s]+|\s+/gu;

const CACHE_PATTERNS = [
  {
    name: 'iso_timestamp',
    severity: 'high',
    category: 'Dynamic Timestamp',
    regex: /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g,
    explanation: 'Time-varying timestamps in the prefix alter token boundaries on every run, preventing prefix cache matching.',
    suggestion: 'Move the timestamp into the user message or prompt suffix after all static instructions.',
  },
  {
    name: 'uuid_v4',
    severity: 'high',
    category: 'Random Identifier',
    regex: /\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g,
    explanation: 'Unique UUIDs inside the prompt prefix prevent prefix sharing across requests or sessions.',
    suggestion: 'Move session or correlation UUIDs to the prompt suffix or pass them in request metadata.',
  },
  {
    name: 'unix_epoch',
    severity: 'high',
    category: 'Dynamic Timestamp',
    regex: /\b1[6-9]\d{8}(?:\d{3})?\b/g,
    explanation: 'Epoch timestamps mutate continuously and break static prefix byte/token alignment.',
    suggestion: 'Relocate epoch timestamps to the end of the prompt.',
  },
  {
    name: 'session_or_request_id',
    severity: 'high',
    category: 'Session Token',
    regex: /\b(?:session[\s_-]?id|req(?:uest)?[\s_-]?id|trace[\s_-]?id)[=:\s]+['"]?([A-Za-z0-9_-]{8,})['"]?/gi,
    explanation: 'Per-request trace or session identifiers early in the prompt fragment prefix cache keys.',
    suggestion: 'Place session or request identifiers after the reusable system instructions.',
  },
  {
    name: 'dynamic_clock_call',
    severity: 'high',
    category: 'Runtime Clock Call',
    regex: /\b(?:datetime\.now\(\)|Date\.now\(\)|time\.time\(\)|new Date\(\))/g,
    explanation: 'Unevaluated or interpolated runtime clock calls indicate non-deterministic prefix generation.',
    suggestion: 'Remove live clock expressions from static instructions or evaluate them in the suffix.',
  },
];

const DEFAULT_STRIP_KEYS = new Set([
  '$schema',
  'examples',
  'example',
  'x-readme-ref',
  'x-internal',
  'x-docs-url',
]);

const FILLER_PATTERNS = [
  [/^\s*(?:hello|hi|hey|greetings)(?:\s+(?:there|assistant|ai))?[\s,!.]*/gi, ''],
  [/^\s*dear\s+assistant[\s,!.]*/gi, ''],
  [/\b(?:thank you(?: so much)?(?:\s+for\s+[^.!?\n]+)?)[,!.\s]*/gi, ''],
  [/\b(?:please\s+(?:make\s+sure\s+to\s+|kindly\s+|remember\s+(?:that|to)\s+)?|kindly\s+|be\s+sure\s+to\s+)/gi, ''],
  [/\b(?:i\s+would\s+(?:really\s+)?(?:appreciate\s+it\s+if\s+you\s+could|like\s+you\s+to)\s+|i\s+want\s+you\s+to\s+|you\s+must\s+(?:always\s+)?|you\s+should\s+(?:always\s+)?)/gi, ''],
  [/\b(?:always\s+)?(?:respond|format(?:\s+your\s+response)?|output)\s+(?:in|as)\s+/gi, 'Format: '],
  [/\b(?:do\s+not|never)\s+/gi, 'Omit: '],
];

const RE_SENTENCE_SPLIT = /(?<=[.!?])(?:\s+|$)|\n+|;\s*/;

export function estimateTokens(text) {
  if (!text) return 0;
  const matches = text.match(RE_TOKEN);
  return matches ? matches.length : Math.max(1, Math.floor(text.length / 4));
}

export function autoDetectContentType(text) {
  const stripped = (text || '').trim();
  if ((stripped.startsWith('{') && stripped.endsWith('}')) || (stripped.startsWith('[') && stripped.endsWith(']'))) {
    return 'json';
  }
  if (/(?:\bINFO\b|\bERROR\b|\bWARN\b|\bDEBUG\b|\bTraceback\b|\bException\b)/.test(text || '')) {
    return 'log';
  }
  return 'prompt';
}

function isErrorLine(line) {
  if (!RE_ERROR_HEURISTIC.test(line)) return false;
  if (RE_ZERO_ERROR_SUMMARY.test(line) && !RE_DEFINITE_ERROR.test(line)) return false;
  return true;
}

function normalizeLogLine(line) {
  return line
    .replace(RE_ISO_TIMESTAMP, '<TIMESTAMP>')
    .replace(RE_BRACKET_DATE, '<TIMESTAMP>')
    .replace(RE_CLOCK_TIME, '<TIME>')
    .replace(RE_HEX_ADDRESS, '<HEX_ADDR>')
    .replace(RE_PID, '<PID>')
    .replace(RE_UUID, '<UUID>')
    .trim();
}

function deduplicateLogLocal(rawLog, contextLines = 3, preserveErrorContext = true) {
  const normalizedInput = rawLog.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalizedInput.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '' && normalizedInput.endsWith('\n')) {
    lines.pop();
  }
  if (lines.length <= 1) return normalizedInput;

  const safeK = preserveErrorContext ? Math.max(0, contextLines) : 0;
  const output = [];
  const contextBuf = [];
  let currentSig = null;
  let repeatCount = 0;
  let pendingFirstLine = null;
  let inStackTrace = false;

  const flushRepeats = (restoreTail = 0) => {
    if (pendingFirstLine !== null) {
      output.push(pendingFirstLine);
      const suppressed = Math.max(0, repeatCount - 1);
      const restoreN = Math.min(restoreTail, suppressed);
      const remaining = suppressed - restoreN;
      if (remaining > 0) {
        output.push(`  [previous line repeated ${remaining} times]`);
      }
      if (restoreN > 0) {
        output.push(...contextBuf.slice(-restoreN));
      }
    }
    currentSig = null;
    repeatCount = 0;
    pendingFirstLine = null;
  };

  for (const line of lines) {
    const errHit = preserveErrorContext && isErrorLine(line);
    const stackHit = preserveErrorContext && inStackTrace && RE_STACK_CONTINUATION.test(line);

    if (errHit || stackHit) {
      flushRepeats(errHit && !inStackTrace ? safeK : 0);
      output.push(line);
      contextBuf.length = 0;
      inStackTrace = true;
      continue;
    }

    inStackTrace = false;
    const sig = normalizeLogLine(line);
    if (sig === currentSig) {
      repeatCount += 1;
    } else {
      flushRepeats(0);
      currentSig = sig;
      repeatCount = 1;
      pendingFirstLine = line;
    }

    if (safeK > 0) {
      contextBuf.push(line);
      if (contextBuf.length > safeK) contextBuf.shift();
    }
  }

  flushRepeats(0);
  return output.join('\n');
}

function stripBoilerplate(node, stripKeys, stripNestedDescriptions = false, depth = 0) {
  if (Array.isArray(node)) {
    return node.map((item) => stripBoilerplate(item, stripKeys, stripNestedDescriptions, depth + 1));
  }
  if (node && typeof node === 'object') {
    const cleaned = {};
    for (const [k, v] of Object.entries(node)) {
      if (stripKeys.has(k) || k.startsWith('x-')) continue;
      if (stripNestedDescriptions && k === 'description' && depth >= 2) continue;
      cleaned[k] = stripBoilerplate(v, stripKeys, stripNestedDescriptions, depth + 1);
    }
    return cleaned;
  }
  return node;
}

function deduplicateArrays(node) {
  if (Array.isArray(node)) {
    const processed = node.map(deduplicateArrays);
    const collapsed = [];
    for (let i = 0; i < processed.length; i++) {
      const item = processed[i];
      const serialized = JSON.stringify(item);
      let count = 1;
      while (i + 1 < processed.length && JSON.stringify(processed[i + 1]) === serialized) {
        count += 1;
        i += 1;
      }
      if (count > 1 && item && typeof item === 'object' && !Array.isArray(item)) {
        collapsed.push({ ...item, __repeated: count });
      } else if (count > 1) {
        collapsed.push(item, `[repeated ${count - 1} more times]`);
      } else {
        collapsed.push(item);
      }
    }
    return collapsed;
  }
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = deduplicateArrays(v);
    }
    return out;
  }
  return node;
}

export function auditCachePrefixLocal(prompt, prefixRatio = 0.2, maxPrefixLines = 50) {
  if (!prompt || !prompt.trim()) return { violations: [], prefixLinesScanned: 0 };
  const lines = prompt.replace(/\r\n/g, '\n').split('\n');
  const totalLines = lines.length;
  const calc = Math.floor(totalLines * prefixRatio);
  const prefixCount = Math.min(Math.max(calc, Math.min(5, totalLines)), maxPrefixLines);
  const violations = [];

  for (let i = 0; i < prefixCount; i++) {
    const line = lines[i];
    for (const pat of CACHE_PATTERNS) {
      pat.regex.lastIndex = 0;
      let m;
      while ((m = pat.regex.exec(line)) !== null) {
        const matched = m[0];
        const severity = pat.name === 'iso_timestamp' && /^\d{4}-\d{2}-\d{2}$/.test(matched) ? 'medium' : pat.severity;
        violations.push({
          line_number: i + 1,
          column: m.index + 1,
          matched_text: matched,
          pattern_name: pat.name,
          severity,
          category: pat.category,
          explanation: pat.explanation,
          suggestion: pat.suggestion,
        });
      }
    }
  }
  return { violations, prefixLinesScanned: prefixCount };
}

export function previewCacheRelocationLocal(prompt, prefixRatio = 0.2) {
  const { violations } = auditCachePrefixLocal(prompt, prefixRatio);
  if (!prompt || violations.length === 0) {
    return { original: prompt, relocated: prompt, violations: [], relocated_line_count: 0 };
  }

  const badLines = new Set(violations.map((v) => v.line_number - 1));
  const lines = prompt.replace(/\r\n/g, '\n').split('\n');
  const staticPrefix = [];
  const relocated = [];

  lines.forEach((line, idx) => {
    if (badLines.has(idx)) relocated.push(line);
    else staticPrefix.push(line);
  });

  if (relocated.length === 0) {
    return { original: prompt, relocated: prompt, violations, relocated_line_count: 0 };
  }

  const staticBody = staticPrefix.join('\n').trim();
  const suffix = relocated.join('\n');
  const relocatedText = staticBody
    ? `${staticBody}\n\n# --- Runtime Context (Relocated Suffix) ---\n${suffix}`
    : suffix;

  return {
    original: prompt,
    relocated: relocatedText,
    violations,
    relocated_line_count: relocated.length,
  };
}

export function compressLocal({
  content,
  contentType = 'auto',
  strategy = 'balanced',
  stages = {},
  options = {},
  pricingModel = 'gpt-4o',
  customPricePerMillion = null,
}) {
  const start = performance.now();
  const resolved = contentType === 'auto' ? autoDetectContentType(content) : contentType;
  let current = content;
  const stagesApplied = [];
  const warnings = [];
  let violations = [];
  let prefixLinesScanned = 0;
  let isLossy = false;
  let isExecutableSchema = null;

  const baseCtxLines = options.log_context_lines ?? 3;
  const effectiveCtxLines =
    strategy === 'safe' ? Math.max(baseCtxLines, 5) : strategy === 'aggressive' ? Math.min(baseCtxLines, 1) : baseCtxLines;

  if ((stages.log_dedup ?? true) && (resolved === 'log' || resolved === 'auto')) {
    current = deduplicateLogLocal(current, effectiveCtxLines, options.preserve_error_context ?? true);
    stagesApplied.push('log_deduplicator');
  }

  if ((stages.json_crush ?? true) && (resolved === 'json' || resolved === 'auto')) {
    try {
      const parsed = JSON.parse(current);
      const stripBoiler =
        strategy === 'safe'
          ? false
          : strategy === 'custom'
          ? options.strip_boilerplate_keys ?? true
          : true;
      const dedupArr =
        strategy === 'aggressive'
          ? true
          : strategy === 'custom'
          ? options.dedup_arrays ?? false
          : false;
      const stripDesc =
        strategy === 'aggressive'
          ? true
          : strategy === 'custom'
          ? options.strip_descriptions ?? false
          : false;

      let transformed = parsed;
      if (stripBoiler || stripDesc) {
        transformed = stripBoilerplate(transformed, stripBoiler ? DEFAULT_STRIP_KEYS : new Set(), stripDesc);
      }
      if (dedupArr) {
        transformed = deduplicateArrays(transformed);
      }

      current = JSON.stringify(transformed);
      stagesApplied.push('json_crusher');
      isLossy = stripBoiler || dedupArr || stripDesc;
      isExecutableSchema = !dedupArr;

      if (stripBoiler) warnings.push('Boilerplate metadata ($schema, examples, x-* extensions) stripped.');
      if (stripDesc) warnings.push('Nested parameter descriptions removed; verify tool parameter clarity before deployment.');
      if (dedupArr) warnings.push('Non-executable lossy output: repeated array items were collapsed with __repeated annotations.');
    } catch (err) {
      warnings.push(`JSON optimization skipped: ${err?.message || 'Invalid JSON syntax'}`);
    }
  }

  if ((stages.cache_audit ?? true) && (resolved === 'prompt' || resolved === 'auto')) {
    const audit = auditCachePrefixLocal(content, options.cache_prefix_ratio ?? 0.2);
    violations = audit.violations;
    prefixLinesScanned = audit.prefixLinesScanned;
    stagesApplied.push('cache_aligner');
  }

  const originalTokens = estimateTokens(content);
  const compressedTokens = estimateTokens(current);
  const tokensSaved = originalTokens - compressedTokens;
  const reductionPct = originalTokens > 0 ? Number(((tokensSaved / originalTokens) * 100).toFixed(2)) : 0;
  const latencyMs = Number((performance.now() - start).toFixed(2));
  const rate = resolveModelRate(pricingModel, customPricePerMillion);

  return {
    original: content,
    compressed: current,
    resolved_content_type: resolved,
    metrics: {
      original_chars: content.length,
      compressed_chars: current.length,
      original_bytes: new Blob([content]).size,
      compressed_bytes: new Blob([current]).size,
      original_tokens: originalTokens,
      compressed_tokens: compressedTokens,
      tokens_saved: tokensSaved,
      token_reduction_pct: reductionPct,
      estimated_cost_saved_usd: calculateSignedCostDelta(tokensSaved, pricingModel, customPricePerMillion),
      processing_time_ms: latencyMs,
      gemini_token_estimate: current ? Math.max(1, Math.round(current.length / 4)) : 0,
      tokenizer_used: 'regex-bpe-estimate',
      is_exact_token_count: false,
      pricing_model: pricingModel,
      price_per_million_usd: rate.costPerMillion,
    },
    cache_violations: violations,
    stages_applied: stagesApplied,
    warnings,
    is_lossy: isLossy,
    is_executable_schema: isExecutableSchema,
    cache_prefix_lines_scanned: prefixLinesScanned,
    _offline: true,
  };
}

export function rewriteLocal({
  content,
  style = 'pipe_delimited',
  pricingModel = 'gpt-4o',
  customPricePerMillion = null,
}) {
  const start = performance.now();
  let cleaned = (content || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (const [pattern, replacement] of FILLER_PATTERNS) {
    cleaned = cleaned.replace(pattern, replacement);
  }

  const parts = cleaned
    .split(RE_SENTENCE_SPLIT)
    .map((p) => p.replace(/\s{2,}/g, ' ').replace(/^[.\s]+|[.\s]+$/g, ''))
    .filter(Boolean);

  let rewritten = (content || '').trim();
  if (parts.length > 0) {
    if (style === 'bullet') rewritten = parts.map((p) => `- ${p}`).join('\n');
    else if (style === 'minimal') rewritten = parts.join('; ');
    else rewritten = parts.join(' | ');
  }

  const originalTokens = estimateTokens(content);
  const compressedTokens = estimateTokens(rewritten);
  const tokensSaved = originalTokens - compressedTokens;
  const reductionPct = originalTokens > 0 ? Number(((tokensSaved / originalTokens) * 100).toFixed(2)) : 0;
  const rate = resolveModelRate(pricingModel, customPricePerMillion);

  return {
    original: content,
    rewritten,
    metrics: {
      original_chars: content.length,
      compressed_chars: rewritten.length,
      original_bytes: new Blob([content]).size,
      compressed_bytes: new Blob([rewritten]).size,
      original_tokens: originalTokens,
      compressed_tokens: compressedTokens,
      tokens_saved: tokensSaved,
      token_reduction_pct: reductionPct,
      estimated_cost_saved_usd: calculateSignedCostDelta(tokensSaved, pricingModel, customPricePerMillion),
      processing_time_ms: Number((performance.now() - start).toFixed(2)),
      gemini_token_estimate: rewritten ? Math.max(1, Math.round(rewritten.length / 4)) : 0,
      tokenizer_used: 'regex-bpe-estimate',
      is_exact_token_count: false,
      pricing_model: pricingModel,
      price_per_million_usd: rate.costPerMillion,
    },
    gemini_model_used: 'local-deterministic-engine',
    was_fallback: true,
    fallback_reason: 'offline_browser_engine',
    rewrite_estimated_cost_usd: 0,
  };
}

export const FALLBACK_FIXTURES = [
  {
    id: 'build-log',
    name: 'Webpack & Jest Build Log',
    description: 'Compacts repetitive compilation logs while isolating buried stack traces and context lines.',
    content_type: 'log',
    content: [
      '2026-11-20T14:01:01.100Z INFO  [webpack] Compiling module src/components/Button.tsx (pid=4821)',
      ...Array.from({ length: 42 }, (_, i) => `2026-11-20T14:01:01.${110 + i}Z INFO  [webpack] Resolving chunk dependency 0x7f8a1c${(i + 10).toString(16)} (pid=4821)`),
      '2026-11-20T14:01:02.001Z WARN  [eslint] Unused variable "legacyCache" in src/hooks/useCompression.js',
      ...Array.from({ length: 28 }, (_, i) => `2026-11-20T14:01:02.${100 + i}Z DEBUG [jest] Worker pool heartbeat ok (pid=4821)`),
      '2026-11-20T14:01:03.410Z INFO  [jest] Running suite: tests/compression.spec.ts',
      '2026-11-20T14:01:03.422Z ERROR TypeError: Cannot read properties of undefined (reading "tokens_saved")',
      '    at MetricsDashboard (src/components/MetricsDashboard.jsx:20:28)',
      '    at renderWithHooks (node_modules/react-dom/cjs/react-dom.development.js:15486:18)',
      '2026-11-20T14:01:03.430Z FAIL  tests/compression.spec.ts — Command failed with exit code 1',
      ...Array.from({ length: 24 }, (_, i) => `2026-11-20T14:01:04.${100 + i}Z INFO  [cleanup] Releasing temporary worker socket 0x9b2d${(i + 10).toString(16)}`),
    ].join('\n'),
  },
  {
    id: 'mcp-schema',
    name: 'MCP Tool Schema (JSON)',
    description: 'Compare Safe lossless minification against Balanced metadata stripping and Aggressive dedup.',
    content_type: 'json',
    content: JSON.stringify(
      {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        'x-internal': true,
        'x-docs-url': 'https://docs.internal.dev/mcp',
        tools: [
          {
            name: 'query_database',
            description: 'Execute a read-only SQL query against the analytics warehouse.',
            examples: [{ sql: 'SELECT count(*) FROM events' }],
            'x-readme-ref': 'db-query-v2',
            parameters: {
              type: 'object',
              properties: {
                sql: { type: 'string', description: 'Read-only SQL statement' },
                limit: { type: 'integer', description: 'Row cap' },
              },
              required: ['sql'],
            },
          },
          ...Array.from({ length: 4 }, () => ({
            name: 'fetch_metrics_shard',
            description: 'Fetch telemetry shard',
            parameters: {
              type: 'object',
              properties: { shard_id: { type: 'string', description: 'Shard key' } },
              required: ['shard_id'],
            },
          })),
        ],
      },
      null,
      2
    ),
  },
  {
    id: 'cache-busting-prompt',
    name: 'System Prompt (Cache Audit)',
    description: 'Audits prompt prefix for volatile variables (UUID, timestamp, session_id) and rewrites prose.',
    content_type: 'prompt',
    content: [
      'Current Date: 2026-11-20T21:03:55Z',
      'Session ID: session_id=req_98a7f6c5d4e3b2a1',
      'Trace UUID: 550e8400-e29b-41d4-a716-446655440000',
      'Hello assistant! Please make sure to always respond in concise bullet points.',
      'I would like you to never include polite greetings or introductory filler like Sure thing.',
      'Kindly ensure all code examples are strictly typed and production ready.',
      'You must always verify edge cases and explain complexity in O(N) terms.',
      'Please make sure to keep your response under 150 words.',
    ].join('\n'),
  },
];
