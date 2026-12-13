import React from 'react';
import { AlertTriangle, SlidersHorizontal } from 'lucide-react';
import Badge from '../../components/ui/Badge';

const STRATEGIES = [
  {
    id: 'safe',
    label: 'Safe',
    hint: 'Preserves meaning and executable structure (lossless JSON minification, 5+ log context lines).',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    hint: 'Removes non-executable schema metadata ($schema, examples, x-*) while keeping tools & descriptions.',
  },
  {
    id: 'aggressive',
    label: 'Aggressive',
    hint: 'Lossy reduction: collapses identical array items with __repeated and strips nested descriptions.',
  },
  {
    id: 'custom',
    label: 'Custom',
    hint: 'Configure individual pipeline options below.',
  },
];

export default function StrategyControls({
  mode,
  strategy,
  onChangeStrategy,
  stages,
  onChangeStages,
  options,
  onChangeOptions,
  isLossy = false,
  isExecutableSchema = null,
}) {
  const currentMeta = STRATEGIES.find((s) => s.id === strategy) || STRATEGIES[0];

  const toggleStage = (key) => {
    onChangeStages((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const updateOption = (key, val) => {
    onChangeOptions((prev) => ({ ...prev, [key]: val }));
  };

  return (
    <div className="bg-surface border border-line rounded-panel p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Strategy Segmented Control */}
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Strategy
          </span>
          <div
            role="group"
            aria-label="Compression strategy"
            className="inline-flex items-center p-0.5 rounded-btn pd-liquid-control"
          >
            {STRATEGIES.map((item) => {
              const active = strategy === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeStrategy(item.id)}
                  className={`px-2.5 py-1 rounded-control text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    active
                      ? 'bg-accent text-accent-fg font-semibold shadow-sm'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Status Badges */}
        <div className="flex flex-wrap items-center gap-2">
          {mode === 'json' && isExecutableSchema === false && (
            <Badge tone="warning">
              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
              Non-executable lossy output
            </Badge>
          )}
          {mode === 'json' && isExecutableSchema === true && !isLossy && (
            <Badge tone="success">Lossless executable JSON</Badge>
          )}
          {mode === 'json' && isExecutableSchema === true && isLossy && (
            <Badge tone="info">Metadata stripped · Arrays intact</Badge>
          )}
        </div>
      </div>

      <p className="text-xs text-ink-secondary">{currentMeta.hint}</p>

      {/* Aggressive warning */}
      {strategy === 'aggressive' && mode === 'json' && (
        <div
          role="note"
          className="flex items-start gap-2 px-3 py-2 rounded-btn bg-[var(--warning-soft)] border border-warning/30 text-xs text-warning"
        >
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Aggressive JSON mode collapses consecutive identical array entries into <code>__repeated</code>{' '}
            annotations and drops nested parameter descriptions. Use Safe or Balanced for executable tool schemas.
          </span>
        </div>
      )}

      {/* Custom Mode Options (contextual per active mode) */}
      {strategy === 'custom' && (
        <div className="pt-2 border-t border-line flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1 text-ink-muted font-medium">
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            Custom options:
          </span>

          {mode === 'log' && (
            <>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
                <input
                  type="checkbox"
                  checked={stages.log_dedup}
                  onChange={() => toggleStage('log_dedup')}
                  className="accent-[var(--accent)] rounded"
                />
                <span>Log deduplication</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
                <input
                  type="checkbox"
                  checked={options.preserve_error_context}
                  onChange={(e) => updateOption('preserve_error_context', e.target.checked)}
                  className="accent-[var(--accent)] rounded"
                />
                <span>Preserve error stack traces</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-ink-secondary">
                <span>Error context lines:</span>
                <select
                  value={options.log_context_lines}
                  onChange={(e) => updateOption('log_context_lines', Number(e.target.value))}
                  className="bg-canvas-alt border border-line rounded-control px-2 py-0.5 text-xs text-ink font-mono"
                >
                  {[0, 1, 2, 3, 5, 8, 10].map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          {mode === 'json' && (
            <>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
                <input
                  type="checkbox"
                  checked={stages.json_crush}
                  onChange={() => toggleStage('json_crush')}
                  className="accent-[var(--accent)] rounded"
                />
                <span>JSON whitespace minification</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
                <input
                  type="checkbox"
                  checked={options.strip_boilerplate_keys}
                  onChange={(e) => updateOption('strip_boilerplate_keys', e.target.checked)}
                  className="accent-[var(--accent)] rounded"
                />
                <span>Strip $schema / examples / x-*</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
                <input
                  type="checkbox"
                  checked={options.strip_descriptions}
                  onChange={(e) => updateOption('strip_descriptions', e.target.checked)}
                  className="accent-[var(--accent)] rounded"
                />
                <span>Strip nested descriptions</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
                <input
                  type="checkbox"
                  checked={options.dedup_arrays}
                  onChange={(e) => updateOption('dedup_arrays', e.target.checked)}
                  className="accent-[var(--accent)] rounded"
                />
                <span>Collapse identical array items (lossy)</span>
              </label>
            </>
          )}

          {(mode === 'prompt' || mode === 'cache') && (
            <>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
                <input
                  type="checkbox"
                  checked={stages.cache_audit}
                  onChange={() => toggleStage('cache_audit')}
                  className="accent-[var(--accent)] rounded"
                />
                <span>KV-cache prefix audit</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-ink-secondary">
                <span>Prefix scan window:</span>
                <select
                  value={options.cache_prefix_ratio}
                  onChange={(e) => updateOption('cache_prefix_ratio', Number(e.target.value))}
                  className="bg-canvas-alt border border-line rounded-control px-2 py-0.5 text-xs text-ink font-mono"
                >
                  <option value={0.1}>10% of lines</option>
                  <option value={0.2}>20% of lines</option>
                  <option value={0.4}>40% of lines</option>
                  <option value={1.0}>100% (full prompt)</option>
                </select>
              </label>
            </>
          )}
        </div>
      )}
    </div>
  );
}
