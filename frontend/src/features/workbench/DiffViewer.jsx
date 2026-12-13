import React, { memo, useMemo, useRef, useState } from 'react';
import {
  Columns2,
  GitCompare,
  FileCode2,
  Layers,
  ChevronUp,
  ChevronDown,
  Link2,
  AlertCircle,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { buildDiffModel } from '../../lib/diffEngine';
import { formatPercent, formatTokens } from '../../lib/formatters';
import Badge from '../../components/ui/Badge';

const VIEW_TABS = [
  { id: 'side', label: 'Side-by-Side', icon: Columns2 },
  { id: 'inline', label: 'Inline Diff', icon: GitCompare },
  { id: 'raw', label: 'Output', icon: FileCode2 },
  { id: 'pipeline', label: 'Pipeline', icon: Layers },
];

const DiffViewer = memo(function DiffViewer({
  original,
  compressedData,
  isLoading,
  error,
  onRetry,
}) {
  const [viewMode, setViewMode] = useState('side');
  const [expandedCollapsedKeys, setExpandedCollapsedKeys] = useState(() => new Set());
  const [syncScroll, setSyncScroll] = useState(true);
  const [activeChangeIdx, setActiveChangeIdx] = useState(0);

  const leftScrollRef = useRef(null);
  const rightScrollRef = useRef(null);
  const inlineScrollRef = useRef(null);
  const syncingRef = useRef(false);
  const hunkRefs = useRef(new Map());

  const compressed = compressedData?.compressed || '';
  const warnings = compressedData?.warnings || [];
  const stagesApplied = compressedData?.stages_applied || [];
  const violations = compressedData?.cache_violations || [];

  const diffModel = useMemo(
    () => buildDiffModel(original, compressed, { contextLines: 2 }),
    [original, compressed]
  );

  const handleSyncScroll = (source) => {
    if (!syncScroll || syncingRef.current) return;
    const srcEl = source === 'left' ? leftScrollRef.current : rightScrollRef.current;
    const dstEl = source === 'left' ? rightScrollRef.current : leftScrollRef.current;
    if (!srcEl || !dstEl) return;
    syncingRef.current = true;
    dstEl.scrollTop = srcEl.scrollTop;
    dstEl.scrollLeft = srcEl.scrollLeft;
    requestAnimationFrame(() => {
      syncingRef.current = false;
    });
  };

  const toggleCollapse = (key) => {
    setExpandedCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const jumpToChange = (dir) => {
    const total = diffModel.changeIndices.length;
    if (total === 0) return;
    const nextIdx = (activeChangeIdx + dir + total) % total;
    setActiveChangeIdx(nextIdx);
    const segIdx = diffModel.changeIndices[nextIdx];
    const segKey = diffModel.segments[segIdx]?.key;
    const el = segKey ? hunkRefs.current.get(segKey) : null;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };

  const renderEmptyOrState = () => {
    if (error) {
      return (
        <div role="alert" className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <div className="p-3 rounded-full bg-[var(--error-soft)] text-danger">
            <AlertCircle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md">
            <p className="text-xs font-semibold text-ink">
              Optimization Request Failed {error.status ? `(HTTP ${error.status})` : ''}
            </p>
            <p className="text-xs text-ink-secondary">{error.message}</p>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-3 py-1.5 rounded-btn bg-surface border border-line hover:bg-elevated text-xs font-medium text-ink"
            >
              Retry Request
            </button>
          )}
        </div>
      );
    }

    if (!original || !original.trim()) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
          <p className="text-xs font-semibold text-ink">Ready to optimize context</p>
          <p className="text-xs text-ink-muted max-w-sm leading-relaxed">
            Enter or import a prompt, build log, or MCP tool schema on the left to inspect diffs,
            token deltas, and prefix cache findings.
          </p>
        </div>
      );
    }

    return null;
  };

  const stateOverlay = renderEmptyOrState();

  return (
    <div className="relative flex flex-col h-full bg-surface border border-line rounded-panel overflow-hidden">
      {/* Header Tabs & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-canvas-alt border-b border-line text-xs">
        <div role="tablist" aria-label="Comparison view mode" className="inline-flex items-center gap-0.5 p-0.5 rounded-btn pd-liquid-control">
          {VIEW_TABS.map(({ id, label, icon: Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setViewMode(id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-control text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  active
                    ? 'bg-surface text-ink border border-line shadow-sm'
                    : 'text-ink-secondary hover:text-ink border border-transparent'
                }`}
              >
                <Icon className="w-3 h-3" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {viewMode === 'side' && (
            <button
              type="button"
              aria-pressed={syncScroll}
              onClick={() => setSyncScroll((v) => !v)}
              title="Toggle synchronized scrolling"
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-control text-[11px] border transition-colors ${
                syncScroll
                  ? 'bg-[var(--accent-soft)] text-accent border-[var(--accent-border)]'
                  : 'bg-surface text-ink-muted border-line hover:text-ink'
              }`}
            >
              <Link2 className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">Sync Scroll</span>
            </button>
          )}

          {viewMode === 'inline' && diffModel.changeIndices.length > 0 && (
            <div className="inline-flex items-center gap-1 text-[11px] text-ink-secondary tabular-nums">
              <span>
                Change {Math.min(activeChangeIdx + 1, diffModel.changeIndices.length)}/{diffModel.changeIndices.length}
              </span>
              <button
                type="button"
                onClick={() => jumpToChange(-1)}
                aria-label="Previous change"
                className="p-1 rounded-control bg-surface border border-line hover:bg-elevated"
              >
                <ChevronUp className="w-3 h-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => jumpToChange(1)}
                aria-label="Next change"
                className="p-1 rounded-control bg-surface border border-line hover:bg-elevated"
              >
                <ChevronDown className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Warning Banner (e.g. invalid JSON or lossy notice) */}
      {warnings.length > 0 && !error && (
        <div className="px-3 py-1.5 bg-[var(--warning-soft)] border-b border-warning/30 text-[11px] text-warning flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
          <span className="truncate">{warnings[0]}</span>
        </div>
      )}

      {/* Loading Scrim */}
      {isLoading && (
        <div className="absolute inset-0 z-20 pd-glass flex items-center justify-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-btn bg-surface border border-line text-xs font-medium text-ink shadow-lg">
            <Loader2 className="w-4 h-4 animate-spin text-accent" aria-hidden="true" />
            <span>Running optimization pipeline...</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      {stateOverlay ? (
        stateOverlay
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Diff summary strip */}
          {viewMode !== 'pipeline' && (
            <div className="px-3 py-1 bg-canvas-alt/60 border-b border-line flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted font-mono tabular-nums">
              <span>
                {diffModel.stats.originalLines} → {diffModel.stats.compressedLines} lines
              </span>
              <span className="flex items-center gap-3">
                <span className="text-danger">- {diffModel.stats.removedCount} removed</span>
                <span className="text-success">+ {diffModel.stats.addedCount} added</span>
              </span>
            </div>
          )}

          {/* Side-by-Side Diff */}
          {viewMode === 'side' && (
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-line">
              <div
                ref={leftScrollRef}
                onScroll={() => handleSyncScroll('left')}
                className="overflow-auto font-mono text-xs leading-[1.6] p-2 bg-canvas-alt/30"
              >
                {diffModel.sideBySideRows.map((row) => {
                  const isDel = row.left.type === 'del';
                  const isEmpty = row.left.type === 'empty';
                  return (
                    <div
                      key={`${row.key}-l`}
                      className={`diff-line-item flex items-start px-1.5 py-0.5 rounded-sm whitespace-pre-wrap break-all ${
                        isDel
                          ? 'bg-[var(--error-soft)] text-ink border-l-2 border-danger'
                          : isEmpty
                          ? 'opacity-35 select-none'
                          : 'text-ink-secondary'
                      }`}
                    >
                      <span className="w-8 flex-shrink-0 text-right pr-2 text-ink-muted select-none tabular-nums">
                        {row.left.line ?? ''}
                      </span>
                      <span className="w-4 flex-shrink-0 select-none font-bold text-danger">
                        {isDel ? '-' : ' '}
                      </span>
                      <span className="flex-1 min-w-0">{row.left.text || ' '}</span>
                    </div>
                  );
                })}
              </div>

              <div
                ref={rightScrollRef}
                onScroll={() => handleSyncScroll('right')}
                className="overflow-auto font-mono text-xs leading-[1.6] p-2"
              >
                {diffModel.sideBySideRows.map((row) => {
                  const isAdd = row.right.type === 'add';
                  const isEmpty = row.right.type === 'empty';
                  return (
                    <div
                      key={`${row.key}-r`}
                      className={`diff-line-item flex items-start px-1.5 py-0.5 rounded-sm whitespace-pre-wrap break-all ${
                        isAdd
                          ? 'bg-[var(--success-soft)] text-ink border-l-2 border-success'
                          : isEmpty
                          ? 'opacity-35 select-none'
                          : 'text-ink-secondary'
                      }`}
                    >
                      <span className="w-8 flex-shrink-0 text-right pr-2 text-ink-muted select-none tabular-nums">
                        {row.right.line ?? ''}
                      </span>
                      <span className="w-4 flex-shrink-0 select-none font-bold text-success">
                        {isAdd ? '+' : ' '}
                      </span>
                      <span className="flex-1 min-w-0">{row.right.text || ' '}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Inline Unified Diff */}
          {viewMode === 'inline' && (
            <div ref={inlineScrollRef} className="flex-1 overflow-auto font-mono text-xs leading-[1.6] p-2 space-y-0.5">
              {diffModel.segments.map((seg) => {
                if (seg.kind === 'collapse') {
                  const expanded = expandedCollapsedKeys.has(seg.key);
                  if (!expanded) {
                    return (
                      <button
                        key={seg.key}
                        type="button"
                        onClick={() => toggleCollapse(seg.key)}
                        className="w-full py-1 px-3 my-1 rounded-control bg-canvas-alt border border-line text-[11px] text-ink-secondary hover:text-ink hover:bg-elevated text-center font-sans transition-colors"
                      >
                        Show {seg.count} unchanged lines
                      </button>
                    );
                  }
                  return seg.hiddenOps.map((op, hIdx) => (
                    <div
                      key={`${seg.key}-h-${hIdx}`}
                      className="diff-line-item flex items-start px-1.5 py-0.5 text-ink-muted whitespace-pre-wrap break-all"
                    >
                      <span className="w-8 flex-shrink-0 text-right pr-2 select-none tabular-nums">
                        {op.origLine ?? ''}
                      </span>
                      <span className="w-8 flex-shrink-0 text-right pr-2 select-none tabular-nums">
                        {op.compLine ?? ''}
                      </span>
                      <span className="w-4 flex-shrink-0 select-none"> </span>
                      <span className="flex-1 min-w-0">{op.text}</span>
                    </div>
                  ));
                }

                const op = seg.op;
                const isAdd = op.type === 'add';
                const isDel = op.type === 'del';
                return (
                  <div
                    key={seg.key}
                    ref={(el) => {
                      if (el) hunkRefs.current.set(seg.key, el);
                      else hunkRefs.current.delete(seg.key);
                    }}
                    className={`diff-line-item flex items-start px-1.5 py-0.5 rounded-sm whitespace-pre-wrap break-all ${
                      isAdd
                        ? 'bg-[var(--success-soft)] text-ink border-l-2 border-success'
                        : isDel
                        ? 'bg-[var(--error-soft)] text-ink border-l-2 border-danger'
                        : 'text-ink-secondary'
                    }`}
                  >
                    <span className="w-8 flex-shrink-0 text-right pr-2 text-ink-muted select-none tabular-nums">
                      {op.origLine ?? ''}
                    </span>
                    <span className="w-8 flex-shrink-0 text-right pr-2 text-ink-muted select-none tabular-nums">
                      {op.compLine ?? ''}
                    </span>
                    <span
                      className={`w-4 flex-shrink-0 select-none font-bold ${
                        isAdd ? 'text-success' : isDel ? 'text-danger' : 'text-ink-muted'
                      }`}
                    >
                      {isAdd ? '+' : isDel ? '-' : ' '}
                    </span>
                    <span className="flex-1 min-w-0">{op.text}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Optimized Raw Output */}
          {viewMode === 'raw' && (
            <pre className="flex-1 overflow-auto p-3.5 font-mono text-xs leading-[1.6] text-ink whitespace-pre-wrap break-words pd-inset">
              {compressed || 'No compressed output yet.'}
            </pre>
          )}

          {/* Pipeline Breakdown */}
          {viewMode === 'pipeline' && (
            <div className="flex-1 overflow-auto p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink">
                  Execution Summary
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="neutral">
                    Resolved: {compressedData?.resolved_content_type || 'auto'}
                  </Badge>
                  <Badge tone={compressedData?.is_lossy ? 'warning' : 'success'}>
                    {compressedData?.is_lossy ? 'Lossy transforms' : 'Lossless'}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {[
                  {
                    key: 'log_deduplicator',
                    title: 'Stage 1: Build Log Deduplicator',
                    desc: 'O(N) sliding-window normalization stripping volatile timestamps, PIDs, UUIDs, and hex addresses while preserving stack traces and k preceding context lines.',
                    applied: stagesApplied.some((s) => s.includes('log')),
                  },
                  {
                    key: 'json_crusher',
                    title: 'Stage 2: JSON & MCP Optimizer',
                    desc: 'Validates JSON syntax and applies Safe minification, Balanced metadata removal, or Aggressive array deduplication.',
                    applied: stagesApplied.some((s) => s.includes('json')),
                  },
                  {
                    key: 'gemini_rewriter',
                    title: 'Stage 3: Declarative Prompt Rewriter',
                    desc: 'On-demand prompt compression using configured Gemini model or deterministic local constraint rules.',
                    applied: stagesApplied.some((s) => s.includes('gemini') || s.includes('rewriter')),
                  },
                  {
                    key: 'cache_aligner',
                    title: 'Stage 4: KV-Cache Prefix Auditor',
                    desc: `Scans the prompt prefix (${compressedData?.cache_prefix_lines_scanned ?? 0} lines scanned) for timestamps, UUIDs, request IDs, and clock calls.`,
                    applied: stagesApplied.some((s) => s.includes('cache')),
                  },
                ].map((stage) => (
                  <div
                    key={stage.key}
                    className={`p-3 rounded-btn border ${
                      stage.applied
                        ? 'bg-canvas-alt border-line'
                        : 'bg-canvas border-line opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold text-ink flex items-center gap-1.5">
                        <CheckCircle2
                          className={`w-3.5 h-3.5 ${stage.applied ? 'text-accent' : 'text-ink-muted'}`}
                          aria-hidden="true"
                        />
                        {stage.title}
                      </span>
                      <Badge tone={stage.applied ? 'accent' : 'neutral'}>
                        {stage.applied ? 'Applied' : 'Skipped'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-ink-secondary leading-relaxed">{stage.desc}</p>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-btn bg-canvas-alt border border-line text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span className="text-ink-secondary">
                  Tokens: {formatTokens(compressedData?.metrics?.original_tokens ?? 0)} →{' '}
                  {formatTokens(compressedData?.metrics?.compressed_tokens ?? 0)} (
                  {formatPercent(compressedData?.metrics?.token_reduction_pct ?? 0)})
                </span>
                <span className="text-ink-secondary">
                  Prefix findings: {violations.length}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export default DiffViewer;
