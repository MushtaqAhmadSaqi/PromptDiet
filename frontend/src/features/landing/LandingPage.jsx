import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Braces,
  FileText,
  Layers,
  Lock,
  MessageSquareCode,
  Play,
  ShieldAlert,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { FALLBACK_FIXTURES, compressLocal, rewriteLocal } from '../../lib/localEngine';
import { formatBytes, formatMs, formatPercent, formatTokens } from '../../lib/formatters';

const ENGINES = [
  {
    id: 'log',
    title: 'Stage 1 · Build Log Compressor',
    icon: FileText,
    summary:
      'Single-pass O(N) sliding window normalizes timestamps, hex pointers, PIDs, and UUIDs before collapsing consecutive repeats while preserving stack traces and preceding context.',
    exampleBefore: '42x INFO [0x7f8a] Resolving chunk...\nERROR TypeError: undefined',
    exampleAfter: 'INFO ... [previous line repeated 39 times]\n+ 2 context lines\nERROR TypeError: undefined',
  },
  {
    id: 'json',
    title: 'Stage 2 · JSON & MCP Optimizer',
    icon: Braces,
    summary:
      'Separates Safe lossless minification from Balanced metadata stripping ($schema, examples, x-*) and explicit Aggressive array deduplication with structural validation.',
    exampleBefore: '{\n  "$schema": "...",\n  "name": "read_file",\n  "examples": ["..."]\n}',
    exampleAfter: '{"name":"read_file"}',
  },
  {
    id: 'prompt',
    title: 'Stage 3 · AI Prompt Rewriter',
    icon: MessageSquareCode,
    summary:
      'On-demand Google Gemini rewriting converts verbose conversational prose into concise declarative constraints while preserving rules, formats, and negative constraints.',
    exampleBefore: 'Hello! Please always reply in JSON and never add greetings.',
    exampleAfter: 'Format: JSON | Preamble: omit',
  },
  {
    id: 'cache',
    title: 'Stage 4 · KV-Cache Prefix Auditor',
    icon: ShieldAlert,
    summary:
      'Scans prompt prefixes for dynamic timestamps, UUIDs, request IDs, and runtime clock calls, surfacing exact L:C coordinates and a previewable suffix relocation.',
    exampleBefore: 'Session: 550e8400-e29b-41d4-a716\nAlways output TypeScript.',
    exampleAfter: 'Always output TypeScript.\n# Runtime Suffix\nSession: 550e8400-...',
  },
];

export default function LandingPage({ onOpenWorkbench, onLoadFixtureInWorkbench, onOpenDocs }) {
  const [heroFixtureId, setHeroFixtureId] = useState('build-log');

  const benchmarkRows = useMemo(() => {
    return FALLBACK_FIXTURES.map((fixture) => {
      if (fixture.content_type === 'prompt') {
        const audit = compressLocal({
          content: fixture.content,
          contentType: 'prompt',
          strategy: 'balanced',
          stages: { cache_audit: true },
        });
        const rewritten = rewriteLocal({ content: fixture.content, style: 'pipe_delimited' });
        return {
          fixture,
          output: rewritten.rewritten,
          metrics: rewritten.metrics,
          violations: audit.cache_violations,
          stagesApplied: [...audit.stages_applied, 'deterministic_rewriter'],
        };
      }
      const res = compressLocal({
        content: fixture.content,
        contentType: fixture.content_type,
        strategy: fixture.content_type === 'json' ? 'balanced' : 'safe',
        stages: { log_dedup: true, json_crush: true, cache_audit: false },
      });
      return {
        fixture,
        output: res.compressed,
        metrics: res.metrics,
        violations: res.cache_violations,
        stagesApplied: res.stages_applied,
      };
    });
  }, []);

  const activeHero =
    benchmarkRows.find((r) => r.fixture.id === heroFixtureId) || benchmarkRows[0];

  const scrollToDemo = () => {
    const el = document.getElementById('demo-benchmarks');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="space-y-16 py-4">
      {/* Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-5 pt-2">
          <Badge tone="accent">AI Context Engineering Workbench</Badge>

          <h1 className="font-display font-bold tracking-tight text-ink text-4xl sm:text-5xl leading-[1.08]">
            Make every token count.
          </h1>

          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed max-w-xl">
            Optimize system prompts, MCP schemas, and build logs before they reach your AI model.
            Reduce redundant context while preserving the information that matters.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button variant="primary" size="md" onClick={onOpenWorkbench}>
              <span>Open Workbench</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="md" onClick={scrollToDemo}>
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Explore a Demo</span>
            </Button>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-line text-xs">
            <div>
              <div className="font-mono font-semibold text-ink">4 Stages</div>
              <div className="text-ink-muted">Logs, JSON, Prompt, Cache</div>
            </div>
            <div>
              <div className="font-mono font-semibold text-ink">Safe / Lossy</div>
              <div className="text-ink-muted">Explicit schema modes</div>
            </div>
            <div>
              <div className="font-mono font-semibold text-ink">Offline Ready</div>
              <div className="text-ink-muted">Local JS + FastAPI</div>
            </div>
          </div>
        </div>

        {/* Live Interactive Product Demo */}
        <div className="lg:col-span-7 bg-surface border border-line rounded-card overflow-hidden shadow-sm">
          <div className="px-4 py-2.5 bg-canvas-alt border-b border-line flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Interactive hero fixture">
              {benchmarkRows.map(({ fixture }) => {
                const active = fixture.id === activeHero.fixture.id;
                return (
                  <button
                    key={fixture.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setHeroFixtureId(fixture.id)}
                    className={`px-2.5 py-1 rounded-control text-xs font-medium transition-colors ${
                      active
                        ? 'bg-accent text-accent-fg font-semibold'
                        : 'bg-surface border border-line text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {fixture.content_type === 'log'
                      ? 'Build Log'
                      : fixture.content_type === 'json'
                      ? 'MCP Schema'
                      : 'System Prompt'}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] font-mono text-ink-muted">
              Illustrative demo fixture · Live deterministic engine
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-line">
            <div className="p-3.5 space-y-2 bg-canvas-alt/40">
              <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
                <span>ORIGINAL INPUT</span>
                <span className="tabular-nums">
                  {formatTokens(activeHero.metrics.original_tokens)} est. tok
                </span>
              </div>
              <pre className="h-44 overflow-auto font-mono text-[11px] leading-relaxed text-ink-secondary whitespace-pre-wrap break-all">
                {activeHero.fixture.content.slice(0, 1200)}
                {activeHero.fixture.content.length > 1200 ? '\n…' : ''}
              </pre>
            </div>

            <div className="p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-accent font-semibold">OPTIMIZED OUTPUT</span>
                <span className="text-success tabular-nums">
                  {formatTokens(activeHero.metrics.compressed_tokens)} tok (-
                  {formatPercent(activeHero.metrics.token_reduction_pct)})
                </span>
              </div>
              <pre className="h-44 overflow-auto font-mono text-[11px] leading-relaxed text-ink whitespace-pre-wrap break-all">
                {activeHero.output.slice(0, 1200)}
                {activeHero.output.length > 1200 ? '\n…' : ''}
              </pre>
            </div>
          </div>

          <div className="px-4 py-2.5 bg-canvas-alt border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-secondary tabular-nums">
              <span>{formatMs(activeHero.metrics.processing_time_ms)}</span>
              <span>·</span>
              <span>{formatBytes(activeHero.metrics.original_bytes)} → {formatBytes(activeHero.metrics.compressed_bytes)}</span>
              {activeHero.violations.length > 0 && (
                <>
                  <span>·</span>
                  <span className="text-warning">{activeHero.violations.length} prefix findings</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => onLoadFixtureInWorkbench(activeHero.fixture)}
              className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
            >
              <span>Inspect in Workbench</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Four Optimization Engines */}
      <section aria-labelledby="engines-heading" className="space-y-5">
        <div className="space-y-1">
          <h2 id="engines-heading" className="font-display font-semibold text-2xl text-ink">
            Four focused optimization stages
          </h2>
          <p className="text-sm text-ink-secondary">
            Preserve meaning and stack-trace context while eliminating mechanical verbosity.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ENGINES.map(({ id, title, icon: Icon, summary, exampleBefore, exampleAfter }) => (
            <article
              key={id}
              className="bg-surface border border-line rounded-card p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-btn bg-canvas-alt border border-line text-accent">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <h3 className="font-display font-semibold text-sm text-ink">{title}</h3>
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">{summary}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                <div className="p-2.5 rounded-btn bg-canvas-alt border border-line text-ink-muted whitespace-pre-wrap break-all">
                  <div className="text-[10px] uppercase tracking-wider mb-1 text-danger">Before</div>
                  {exampleBefore}
                </div>
                <div className="p-2.5 rounded-btn bg-canvas-alt border border-line text-ink whitespace-pre-wrap break-all">
                  <div className="text-[10px] uppercase tracking-wider mb-1 text-success">After</div>
                  {exampleAfter}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Reproducible Interactive Benchmarks */}
      <section id="demo-benchmarks" aria-labelledby="benchmarks-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="benchmarks-heading" className="font-display font-semibold text-2xl text-ink">
              Live fixture benchmarks
            </h2>
            <p className="text-xs text-ink-secondary mt-1">
              Measured directly in your browser using the deterministic engine on included demo fixtures (heuristic BPE estimate; server uses tiktoken when cached).
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={onOpenWorkbench}>
            Run your own payload
          </Button>
        </div>

        <div className="bg-surface border border-line rounded-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-canvas-alt border-b border-line text-[11px] uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="py-3 px-4">Fixture</th>
                <th className="py-3 px-4">Original</th>
                <th className="py-3 px-4">Optimized</th>
                <th className="py-3 px-4">Reduction</th>
                <th className="py-3 px-4">Duration</th>
                <th className="py-3 px-4">Stages</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums font-mono">
              {benchmarkRows.map(({ fixture, metrics, stagesApplied }) => (
                <tr key={fixture.id} className="hover:bg-canvas-alt/50">
                  <td className="py-3 px-4 font-sans font-medium text-ink">
                    {fixture.name}
                  </td>
                  <td className="py-3 px-4 text-ink-secondary">
                    {formatTokens(metrics.original_tokens)} tok ({formatBytes(metrics.original_bytes)})
                  </td>
                  <td className="py-3 px-4 text-ink">
                    {formatTokens(metrics.compressed_tokens)} tok ({formatBytes(metrics.compressed_bytes)})
                  </td>
                  <td className="py-3 px-4 text-accent font-semibold">
                    {formatPercent(metrics.token_reduction_pct)}
                  </td>
                  <td className="py-3 px-4 text-ink-secondary">
                    {formatMs(metrics.processing_time_ms)}
                  </td>
                  <td className="py-3 px-4 font-sans text-ink-muted">
                    {stagesApplied.join(', ')}
                  </td>
                  <td className="py-3 px-4 text-right font-sans">
                    <button
                      type="button"
                      onClick={() => onLoadFixtureInWorkbench(fixture)}
                      className="text-accent hover:underline font-medium"
                    >
                      Open →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Architecture & Privacy Matrix */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-surface border border-line rounded-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent" aria-hidden="true" />
            <h2 className="font-display font-semibold text-base text-ink">
              Technical Architecture
            </h2>
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed">
            PromptDiet separates fast deterministic compression from optional LLM rewriting.
          </p>
          <div className="space-y-2 text-xs font-mono">
            <div className="p-3 rounded-btn bg-canvas-alt border border-line">
              <div className="text-ink font-semibold">1. React + Vite Client</div>
              <div className="text-ink-muted mt-0.5">
                Split-pane editor, LCS diff engine, local fallback engine, browser-local templates &amp; analytics.
              </div>
            </div>
            <div className="p-3 rounded-btn bg-canvas-alt border border-line">
              <div className="text-ink font-semibold">2. FastAPI Service (POST /api/compress)</div>
              <div className="text-ink-muted mt-0.5">
                Deterministic Stages 1, 2, 4 + tiktoken/heuristic tokenization + SQLite / optional Supabase persistence.
              </div>
            </div>
            <div className="p-3 rounded-btn bg-canvas-alt border border-line">
              <div className="text-ink font-semibold">3. Google Gemini (POST /api/rewrite · Opt-in)</div>
              <div className="text-ink-muted mt-0.5">
                Called only when you explicitly click Rewrite. Falls back to local rules when unconfigured.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenDocs}
            className="text-xs font-medium text-accent hover:underline inline-flex items-center gap-1"
          >
            <span>Read API Documentation</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-surface border border-line rounded-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-accent" aria-hidden="true" />
            <h2 className="font-display font-semibold text-base text-ink">
              Data &amp; Privacy Boundaries
            </h2>
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed">
            PromptDiet is transparent about where your prompts, logs, and schemas are processed:
          </p>
          <ul className="space-y-2.5 text-xs text-ink-secondary">
            <li className="p-3 rounded-btn bg-canvas-alt border border-line">
              <strong className="text-ink block mb-0.5">Browser-Local</strong>
              Diff calculation, offline fallback compression, personal templates in <code>localStorage</code>, and browser analytics never leave your device unless a backend is connected.
            </li>
            <li className="p-3 rounded-btn bg-canvas-alt border border-line">
              <strong className="text-ink block mb-0.5">Configured FastAPI Backend</strong>
              When connected, payloads sent to <code>/api/compress</code> are processed on your FastAPI host and only aggregate token/latency metrics (not raw prompt text) are stored in run telemetry.
            </li>
            <li className="p-3 rounded-btn bg-canvas-alt border border-line">
              <strong className="text-ink block mb-0.5">External AI Provider (Google Gemini)</strong>
              Content is transmitted to Google Gemini <strong>only</strong> when you explicitly click &ldquo;Rewrite with Gemini&rdquo; and an API key is configured on the server.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
