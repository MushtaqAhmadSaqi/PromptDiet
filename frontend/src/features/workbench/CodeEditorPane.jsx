import React, { useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Upload,
  Trash2,
  Undo2,
  Redo2,
  Wand2,
  BookOpen,
} from 'lucide-react';
import { estimateTokens } from '../../lib/localEngine';
import { countWords, formatBytes, formatTokens } from '../../lib/formatters';

const MAX_FILE_BYTES = 512_000;

export default function CodeEditorPane({
  content,
  onChange,
  mode,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  fixtures = [],
  onSelectFixture,
  highlightedLine = null,
  editorRef,
  onNotify,
}) {
  const gutterRef = useRef(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const lines = useMemo(() => (content ? content.split('\n') : ['']), [content]);
  const lineCount = content ? lines.length : 0;
  const wordCount = useMemo(() => countWords(content), [content]);
  const charCount = content.length;
  const byteCount = useMemo(() => new Blob([content]).size, [content]);
  const estTokens = useMemo(() => estimateTokens(content), [content]);
  const overLimit = byteCount > MAX_FILE_BYTES;

  const handleScroll = (e) => {
    if (gutterRef.current) {
      gutterRef.current.scrollTop = e.target.scrollTop;
    }
  };

  const handleFileLoad = (file) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      onNotify?.({
        title: 'File Too Large',
        message: `"${file.name}" (${formatBytes(file.size)}) exceeds the 500 KB limit.`,
        type: 'error',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (text.includes('\u0000')) {
        onNotify?.({
          title: 'Unsupported File',
          message: `"${file.name}" appears to contain binary data. Upload UTF-8 text, logs, or JSON.`,
          type: 'error',
        });
        return;
      }
      onChange(text);
      onNotify?.({
        title: 'File Imported',
        message: `Loaded "${file.name}" (${formatBytes(file.size)}).`,
        type: 'success',
      });
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handlePasteClipboard = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text) {
          onChange(text);
          onNotify?.({ title: 'Pasted from Clipboard', message: `${formatTokens(text.length)} characters loaded.`, type: 'info' });
        }
      }
    } catch {
      onNotify?.({
        title: 'Clipboard Permission Denied',
        message: 'Paste directly into the editor using Cmd/Ctrl+V.',
        type: 'warning',
      });
    }
  };

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(content);
      onChange(JSON.stringify(parsed, null, 2));
      onNotify?.({ title: 'JSON Formatted', message: 'Pretty-printed with 2-space indentation.', type: 'success' });
    } catch (err) {
      onNotify?.({
        title: 'Invalid JSON',
        message: err?.message || 'Cannot format malformed JSON.',
        type: 'error',
      });
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        handleFileLoad(e.dataTransfer?.files?.[0]);
      }}
      className={`relative flex flex-col h-full bg-surface border rounded-panel overflow-hidden transition-colors ${
        isDragOver
          ? 'border-accent ring-2 ring-[var(--accent-border)]'
          : 'border-line focus-within:border-accent/60'
      }`}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-canvas-alt border-b border-line text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink uppercase tracking-wider text-[11px]">
            Original Input
          </span>
          {fixtures.length > 0 && (
            <div className="inline-flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5 text-ink-muted hidden sm:block" aria-hidden="true" />
              <select
                aria-label="Load sample fixture"
                defaultValue=""
                onChange={(e) => {
                  const chosen = fixtures.find((f) => f.id === e.target.value);
                  if (chosen) onSelectFixture?.(chosen);
                  e.target.value = '';
                }}
                className="bg-surface border border-line rounded-control px-2 py-0.5 text-[11px] text-ink-secondary hover:text-ink cursor-pointer"
              >
                <option value="" disabled>
                  Load Sample...
                </option>
                {fixtures.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo"
            aria-label="Undo edit"
            className="p-1.5 rounded-control hover:bg-elevated text-ink-secondary hover:text-ink disabled:opacity-35 transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo"
            aria-label="Redo edit"
            className="p-1.5 rounded-control hover:bg-elevated text-ink-secondary hover:text-ink disabled:opacity-35 transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          {mode === 'json' && (
            <button
              type="button"
              onClick={handleFormatJson}
              disabled={!content.trim()}
              title="Pretty-print valid JSON"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-control hover:bg-elevated text-ink-secondary hover:text-ink disabled:opacity-35 transition-colors"
            >
              <Wand2 className="w-3 h-3" aria-hidden="true" />
              <span>Format</span>
            </button>
          )}

          <button
            type="button"
            onClick={handlePasteClipboard}
            title="Paste from clipboard"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-control hover:bg-elevated text-ink-secondary hover:text-ink transition-colors"
          >
            <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Paste</span>
          </button>

          <label
            title="Import .txt, .log, .json, or .md file (max 500 KB)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-control hover:bg-elevated text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Import</span>
            <input
              type="file"
              accept=".txt,.log,.json,.md"
              className="hidden"
              onChange={(e) => {
                handleFileLoad(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => onChange('')}
            disabled={!content}
            aria-label="Clear input"
            title="Clear input"
            className="p-1.5 rounded-control hover:bg-elevated text-ink-secondary hover:text-danger disabled:opacity-35 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Drag Drop Overlay */}
      {isDragOver && (
        <div className="absolute inset-0 z-20 pd-glass flex items-center justify-center pointer-events-none">
          <div className="px-4 py-2.5 rounded-card bg-surface border border-accent text-ink text-xs font-medium shadow-lg">
            Drop .log, .json, .md, or .txt file (max 500 KB)
          </div>
        </div>
      )}

      {/* Editor Body with Line Number Gutter */}
      <div className="relative flex-1 min-h-0 flex pd-inset">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-11 flex-shrink-0 py-3 pr-2 pl-1 text-right font-mono text-xs leading-[1.6] text-ink-muted select-none overflow-hidden border-r border-line bg-canvas-alt/60 tabular-nums"
        >
          {lines.map((_, idx) => {
            const lineNum = idx + 1;
            const isHighlighted = highlightedLine === lineNum;
            return (
              <div
                key={lineNum}
                className={
                  isHighlighted
                    ? 'bg-[var(--warning-soft)] text-warning font-semibold rounded-sm px-1 -mr-1'
                    : ''
                }
              >
                {lineNum}
              </div>
            );
          })}
        </div>

        <textarea
          ref={editorRef}
          aria-label="Original input editor"
          value={content}
          onChange={(e) => onChange(e.target.value)}
          onScroll={handleScroll}
          spellCheck={false}
          placeholder="Paste a system prompt, build log, or MCP JSON schema — or select a sample fixture above..."
          className="flex-1 w-full h-full bg-transparent px-3.5 py-3 font-mono text-xs leading-[1.6] text-ink placeholder-ink-muted resize-none focus:outline-none overflow-auto"
        />
      </div>

      {/* Footer Status */}
      <div className="px-3 py-1.5 bg-canvas-alt border-t border-line flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted font-mono tabular-nums">
        <span>
          {lineCount} lines · {formatTokens(wordCount)} words · {formatTokens(charCount)} chars · {formatBytes(byteCount)}
        </span>
        <span className={overLimit ? 'text-danger font-semibold' : ''}>
          Est. ~{formatTokens(estTokens)} tok {overLimit ? '(exceeds 500 KB limit)' : '/ 500 KB max'}
        </span>
      </div>
    </div>
  );
}
