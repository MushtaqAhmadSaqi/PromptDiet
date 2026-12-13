import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  Play,
  X,
} from 'lucide-react';
import ModeSelector from './ModeSelector';
import StrategyControls from './StrategyControls';
import MetricsBar from './MetricsBar';
import CodeEditorPane from './CodeEditorPane';
import DiffViewer from './DiffViewer';
import CacheAuditPanel from './CacheAuditPanel';
import GeminiRewriteBar from './GeminiRewriteBar';
import Button from '../../components/ui/Button';
import { ApiError, createTemplate, fetchFixtures, rewritePayload } from '../../services/apiClient';
import { FALLBACK_FIXTURES, rewriteLocal } from '../../lib/localEngine';
import { recordLocalRun } from '../../lib/localAnalytics';

async function copyText(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

export default function WorkbenchView({
  content,
  onChangeContent,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  compression,
  pricingModel,
  onChangePricingModel,
  customPricePerMillion,
  onChangeCustomPrice,
  telemetryEnabled,
  health,
  onNotify,
  onSavedTemplate,
  isFullscreen,
  onToggleFullscreen,
  quickSaveOpen,
  onSetQuickSaveOpen,
}) {
  const {
    mode,
    setMode,
    strategy,
    setStrategy,
    stages,
    setStages,
    options,
    setOptions,
    compressedData,
    setCompressedData,
    isLoading,
    error,
    runOptimizeNow,
  } = compression;

  const [fixtures, setFixtures] = useState(FALLBACK_FIXTURES);
  const [rewriteStyle, setRewriteStyle] = useState('pipe_delimited');
  const [isRewriting, setIsRewriting] = useState(false);
  const [rewriteNotice, setRewriteNotice] = useState(null);
  const [rewriteCostUsd, setRewriteCostUsd] = useState(null);
  const [copied, setCopied] = useState(false);
  const [highlightedLine, setHighlightedLine] = useState(null);
  const [saveName, setSaveName] = useState('');
  const [saveTags, setSaveTags] = useState('');

  const editorRef = useRef(null);
  const saveDialogRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchFixtures(controller.signal)
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) setFixtures(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const dialog = saveDialogRef.current;
    if (!dialog) return;
    if (quickSaveOpen && !dialog.open) dialog.showModal();
    else if (!quickSaveOpen && dialog.open) dialog.close();
  }, [quickSaveOpen]);

  const outputText = compressedData?.compressed || '';

  const handleSelectFixture = (fixture) => {
    if (!fixture) return;
    if (fixture.content_type === 'log') setMode('log');
    else if (fixture.content_type === 'json') setMode('json');
    else setMode('cache');
    onChangeContent(fixture.content);
    setRewriteNotice(null);
    setRewriteCostUsd(null);
    onNotify?.({
      title: 'Sample Loaded',
      message: `Loaded "${fixture.name}".`,
      type: 'info',
    });
  };

  const handleCopy = useCallback(async () => {
    if (!outputText) return;
    const ok = await copyText(outputText);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
      onNotify?.({ title: 'Copied', message: 'Optimized output copied to clipboard.', type: 'success' });
    } else {
      onNotify?.({ title: 'Copy Failed', message: 'Browser blocked clipboard access.', type: 'error' });
    }
  }, [outputText, onNotify]);

  const handleDownload = () => {
    if (!outputText) return;
    const ext = mode === 'json' ? 'json' : mode === 'log' ? 'log' : 'txt';
    const blob = new Blob([outputText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `promptdiet-optimized.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleRewrite = async () => {
    if (!content.trim() || isRewriting) return;
    setIsRewriting(true);
    setRewriteNotice(null);
    setRewriteCostUsd(null);

    try {
      const res = await rewritePayload({
        content,
        style: rewriteStyle,
        maxOutputTokens: 350,
        pricingModel,
        customPricePerMillion,
        recordTelemetry: telemetryEnabled,
      });

      setCompressedData((prev) => ({
        original: res.original,
        compressed: res.rewritten,
        resolved_content_type: 'prompt',
        metrics: res.metrics,
        cache_violations: prev?.cache_violations || [],
        stages_applied: [`gemini_rewriter (${res.gemini_model_used})`],
        warnings: [],
        is_lossy: true,
        is_executable_schema: null,
        cache_prefix_lines_scanned: prev?.cache_prefix_lines_scanned ?? 0,
      }));
      setRewriteCostUsd(res.rewrite_estimated_cost_usd || 0);

      if (res.was_fallback) {
        setRewriteNotice(
          `Processed via deterministic local fallback (${res.fallback_reason || 'unavailable'}).`
        );
      } else {
        setRewriteNotice(`Rewritten with ${res.gemini_model_used}.`);
      }

      if (telemetryEnabled && res.metrics) {
        recordLocalRun({
          content_type: 'prompt',
          strategy: 'rewrite',
          original_tokens: res.metrics.original_tokens,
          compressed_tokens: res.metrics.compressed_tokens,
          token_reduction_pct: res.metrics.token_reduction_pct,
          estimated_cost_saved: res.metrics.estimated_cost_saved_usd,
          processing_time_ms: res.metrics.processing_time_ms,
        });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        onNotify?.({ title: 'Rewrite Blocked', message: err.message, type: 'error' });
      } else {
        const localRes = rewriteLocal({
          content,
          style: rewriteStyle,
          pricingModel,
          customPricePerMillion,
        });
        setCompressedData((prev) => ({
          original: localRes.original,
          compressed: localRes.rewritten,
          resolved_content_type: 'prompt',
          metrics: localRes.metrics,
          cache_violations: prev?.cache_violations || [],
          stages_applied: ['gemini_rewriter (local-deterministic-engine)'],
          warnings: [],
          is_lossy: true,
        }));
        setRewriteNotice('Backend unreachable — rewritten locally with deterministic rules.');
      }
    } finally {
      setIsRewriting(false);
    }
  };

  const handleJumpToLine = (lineNum) => {
    setHighlightedLine(lineNum);
    const el = editorRef.current;
    if (!el) return;
    const allLines = content.split('\n');
    let offset = 0;
    for (let i = 0; i < Math.min(lineNum - 1, allLines.length); i++) {
      offset += allLines[i].length + 1;
    }
    el.focus();
    el.setSelectionRange(offset, offset + (allLines[lineNum - 1]?.length || 0));
    const approxLineHeight = 19.2;
    el.scrollTop = Math.max(0, (lineNum - 3) * approxLineHeight);
  };

  const handleQuickSaveTemplate = async (e) => {
    e.preventDefault();
    if (!saveName.trim() || !content.trim()) return;
    const payload = {
      name: saveName.trim(),
      content,
      content_type: mode === 'log' ? 'log' : mode === 'json' ? 'json' : 'prompt',
      tags: saveTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    };

    try {
      const saved = await createTemplate(payload);
      onSavedTemplate?.(saved);
    } catch {
      onSavedTemplate?.({
        ...payload,
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }

    setSaveName('');
    setSaveTags('');
    onSetQuickSaveOpen(false);
    onNotify?.({ title: 'Template Saved', message: `Saved "${payload.name}".`, type: 'success' });
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-40 bg-canvas p-4 sm:p-5 flex flex-col gap-3 overflow-y-auto'
          : 'space-y-3'
      }
    >
      {/* Top Workspace Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ModeSelector mode={mode} onChangeMode={setMode} />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={runOptimizeNow}
            disabled={!content.trim() || isLoading}
            title="Optimize input (Cmd/Ctrl + Enter)"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Optimize</span>
            <kbd className="hidden sm:inline text-[10px] font-mono opacity-80 ml-0.5">⌘↵</kbd>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopy}
            disabled={!outputText}
            title="Copy optimized output"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-success" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleDownload}
            disabled={!outputText}
            title="Download optimized output"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Export</span>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onSetQuickSaveOpen(true)}
            disabled={!content.trim()}
            title="Save input as template"
          >
            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Save Template</span>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title="Toggle fullscreen (Cmd/Ctrl+Shift+F)"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {/* Mode-Specific Controls */}
      <StrategyControls
        mode={mode}
        strategy={strategy}
        onChangeStrategy={setStrategy}
        stages={stages}
        onChangeStages={setStages}
        options={options}
        onChangeOptions={setOptions}
        isLossy={compressedData?.is_lossy}
        isExecutableSchema={compressedData?.is_executable_schema}
      />

      {mode === 'prompt' && (
        <GeminiRewriteBar
          style={rewriteStyle}
          onChangeStyle={setRewriteStyle}
          onRewrite={handleRewrite}
          isRewriting={isRewriting}
          disabled={!content.trim()}
          geminiConfigured={Boolean(health?.gemini_configured)}
          geminiModel={health?.gemini_model || 'gemini-2.5-flash-lite'}
          rewriteNotice={rewriteNotice}
          onDismissNotice={() => setRewriteNotice(null)}
        />
      )}

      {/* Split-Pane Editor & Diff Comparison */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-2 gap-3 ${
          isFullscreen ? 'flex-1 min-h-[420px]' : 'h-[620px] lg:h-[520px]'
        }`}
      >
        <CodeEditorPane
          content={content}
          onChange={(nextVal) => {
            setHighlightedLine(null);
            onChangeContent(nextVal);
          }}
          mode={mode}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={onUndo}
          onRedo={onRedo}
          fixtures={fixtures}
          onSelectFixture={handleSelectFixture}
          highlightedLine={highlightedLine}
          editorRef={editorRef}
          onNotify={onNotify}
        />

        <DiffViewer
          original={content}
          compressedData={compressedData}
          isLoading={isLoading || isRewriting}
          error={error}
          onRetry={runOptimizeNow}
        />
      </div>

      {/* KV-Cache Audit Findings (shown in Prompt & Cache modes) */}
      {(mode === 'prompt' || mode === 'cache') && (
        <CacheAuditPanel
          content={content}
          violations={compressedData?.cache_violations || []}
          linesScanned={compressedData?.cache_prefix_lines_scanned || 0}
          prefixRatio={options.cache_prefix_ratio}
          onJumpToLine={handleJumpToLine}
          onApplyRelocation={(relocated, movedLines) => {
            onChangeContent(relocated);
            onNotify?.({
              title: 'Relocation Applied',
              message: `Moved ${movedLines} volatile line(s) to the prompt suffix.`,
              type: 'success',
            });
          }}
        />
      )}

      {/* Telemetry & Cost Metrics */}
      <MetricsBar
        metrics={compressedData?.metrics}
        stagesApplied={compressedData?.stages_applied || []}
        pricingModel={pricingModel}
        onChangePricingModel={onChangePricingModel}
        customPricePerMillion={customPricePerMillion}
        onChangeCustomPrice={onChangeCustomPrice}
        rewriteCostUsd={rewriteCostUsd}
      />

      {/* Quick Save Template Modal */}
      <dialog
        ref={saveDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          onSetQuickSaveOpen(false);
        }}
        onClick={(e) => {
          if (e.target === saveDialogRef.current) onSetQuickSaveOpen(false);
        }}
        aria-labelledby="pd-quicksave-title"
        className="pd-dialog max-w-md"
      >
        <form
          onSubmit={handleQuickSaveTemplate}
          className="bg-surface border border-line rounded-modal shadow-2xl overflow-hidden text-ink"
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-line">
            <h3 id="pd-quicksave-title" className="font-display font-semibold text-sm">
              Save to Template Library
            </h3>
            <button
              type="button"
              onClick={() => onSetQuickSaveOpen(false)}
              aria-label="Close save dialog"
              className="p-1 rounded-control text-ink-muted hover:text-ink"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="p-5 space-y-3 text-xs">
            <div>
              <label htmlFor="pd-qs-name" className="block text-ink-secondary font-medium mb-1">
                Template Name
              </label>
              <input
                id="pd-qs-name"
                type="text"
                required
                maxLength={100}
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="e.g. Strict TypeScript Reviewer"
                className="w-full bg-canvas-alt border border-line rounded-btn px-3 py-2 text-ink"
              />
            </div>
            <div>
              <label htmlFor="pd-qs-tags" className="block text-ink-secondary font-medium mb-1">
                Tags (comma-separated)
              </label>
              <input
                id="pd-qs-tags"
                type="text"
                value={saveTags}
                onChange={(e) => setSaveTags(e.target.value)}
                placeholder="e.g. system-prompt, typescript"
                className="w-full bg-canvas-alt border border-line rounded-btn px-3 py-2 text-ink"
              />
            </div>
          </div>
          <div className="px-5 py-3 bg-canvas-alt border-t border-line flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => onSetQuickSaveOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={!saveName.trim()}>
              Save Template
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
