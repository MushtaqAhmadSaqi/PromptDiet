import React from 'react';
import { MessageSquareCode, FileText, Braces, ShieldAlert } from 'lucide-react';

export const WORKBENCH_MODES = [
  {
    id: 'prompt',
    label: 'Prompt Optimizer',
    shortLabel: 'Prompt',
    icon: MessageSquareCode,
    description: 'Declarative prompt rewriting and prefix cache audit',
  },
  {
    id: 'log',
    label: 'Build Log Compressor',
    shortLabel: 'Build Log',
    icon: FileText,
    description: 'O(N) log deduplication preserving error traces and context',
  },
  {
    id: 'json',
    label: 'JSON & MCP Optimizer',
    shortLabel: 'JSON / MCP',
    icon: Braces,
    description: 'Lossless minification and optional schema boilerplate reduction',
  },
  {
    id: 'cache',
    label: 'KV-Cache Auditor',
    shortLabel: 'KV-Cache',
    icon: ShieldAlert,
    description: 'Detect volatile prefix tokens and preview suffix relocation',
  },
];

export default function ModeSelector({ mode, onChangeMode }) {
  return (
    <div
      role="tablist"
      aria-label="Optimization modes"
      className="inline-flex flex-wrap items-center gap-1 p-1 rounded-btn pd-liquid-control"
    >
      {WORKBENCH_MODES.map(({ id, label, shortLabel, icon: Icon }) => {
        const active = mode === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChangeMode(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              active
                ? 'bg-surface text-ink border border-line shadow-sm'
                : 'text-ink-secondary hover:text-ink border border-transparent'
            }`}
          >
            <Icon
              className={`w-3.5 h-3.5 ${active ? 'text-accent' : 'text-ink-muted'}`}
              aria-hidden="true"
            />
            <span className="hidden md:inline">{label}</span>
            <span className="md:hidden">{shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
