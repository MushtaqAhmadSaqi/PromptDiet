import React, { useId } from 'react';
import { MODEL_PRICING, calculateSignedCostDelta, resolveModelRate } from '../../lib/pricing';
import {
  formatBytes,
  formatCost,
  formatMs,
  formatPercent,
  formatSignedTokens,
  formatTokens,
} from '../../lib/formatters';
import Badge from '../../components/ui/Badge';

export default function MetricsBar({
  metrics,
  stagesApplied = [],
  pricingModel,
  onChangePricingModel,
  customPricePerMillion,
  onChangeCustomPrice,
  rewriteCostUsd = null,
}) {
  const modelSelectId = useId();
  const customPriceId = useId();

  const origTokens = metrics?.original_tokens ?? 0;
  const compTokens = metrics?.compressed_tokens ?? 0;
  const tokensSaved = metrics?.tokens_saved ?? 0;
  const reductionPct = metrics?.token_reduction_pct ?? 0;
  const latencyMs = metrics?.processing_time_ms ?? 0;
  const origBytes = metrics?.original_bytes ?? 0;
  const compBytes = metrics?.compressed_bytes ?? 0;
  const tokenizerLabel = metrics?.tokenizer_used || 'regex-bpe-estimate';
  const isExact = Boolean(metrics?.is_exact_token_count);

  const rate = resolveModelRate(pricingModel, customPricePerMillion);
  const costSaved = calculateSignedCostDelta(tokensSaved, pricingModel, customPricePerMillion);

  const isExpanded = tokensSaved < 0;
  const retainedWidth =
    origTokens > 0 ? Math.min(100, Math.max(0, (compTokens / origTokens) * 100)) : 0;
  const savedWidth =
    origTokens > 0 && tokensSaved > 0 ? Math.min(100 - retainedWidth, (tokensSaved / origTokens) * 100) : 0;

  return (
    <section
      aria-label="Optimization telemetry"
      className="bg-surface border border-line rounded-panel p-3.5 space-y-3"
    >
      {/* Primary Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
        <div className="p-2.5 rounded-btn bg-canvas-alt border border-line">
          <div className="text-[11px] text-ink-muted font-medium">Original Tokens</div>
          <div className="mt-1 text-lg font-mono font-semibold text-ink tabular-nums">
            {formatTokens(origTokens)}
          </div>
          <div className="text-[11px] text-ink-muted font-mono tabular-nums">
            {formatBytes(origBytes)}
          </div>
        </div>

        <div className="p-2.5 rounded-btn bg-canvas-alt border border-line">
          <div className="text-[11px] text-ink-muted font-medium">Optimized Tokens</div>
          <div className="mt-1 text-lg font-mono font-semibold text-ink tabular-nums">
            {formatTokens(compTokens)}
          </div>
          <div className="text-[11px] text-ink-muted font-mono tabular-nums">
            {formatBytes(compBytes)}
          </div>
        </div>

        <div className="p-2.5 rounded-btn bg-canvas-alt border border-line">
          <div className="text-[11px] text-ink-muted font-medium">Token Delta</div>
          <div
            className={`mt-1 text-lg font-mono font-semibold tabular-nums ${
              isExpanded ? 'text-danger' : tokensSaved > 0 ? 'text-accent' : 'text-ink'
            }`}
          >
            {formatSignedTokens(tokensSaved)}
          </div>
          <div className="text-[11px] text-ink-muted">
            {isExpanded ? 'Output expanded' : tokensSaved > 0 ? 'Tokens eliminated' : 'Unchanged'}
          </div>
        </div>

        <div className="p-2.5 rounded-btn bg-canvas-alt border border-line">
          <div className="text-[11px] text-ink-muted font-medium">Reduction</div>
          <div
            className={`mt-1 text-lg font-mono font-semibold tabular-nums ${
              isExpanded ? 'text-danger' : reductionPct > 0 ? 'text-success' : 'text-ink'
            }`}
          >
            {formatPercent(reductionPct)}
          </div>
          <div className="text-[11px] text-ink-muted">
            {isExact ? 'Exact BPE count' : 'Estimated token count'}
          </div>
        </div>

        <div className="p-2.5 rounded-btn bg-canvas-alt border border-line">
          <div className="text-[11px] text-ink-muted font-medium">Est. Input Savings</div>
          <div
            className={`mt-1 text-lg font-mono font-semibold tabular-nums ${
              costSaved < 0 ? 'text-danger' : costSaved > 0 ? 'text-success' : 'text-ink'
            }`}
          >
            {formatCost(costSaved)}
          </div>
          <div className="text-[11px] text-ink-muted truncate" title={`${rate.name} @ $${rate.costPerMillion}/1M`}>
            Hypothetical · ${rate.costPerMillion}/1M
          </div>
        </div>

        <div className="p-2.5 rounded-btn bg-canvas-alt border border-line">
          <div className="text-[11px] text-ink-muted font-medium">Duration</div>
          <div className="mt-1 text-lg font-mono font-semibold text-ink tabular-nums">
            {formatMs(latencyMs)}
          </div>
          <div className="text-[11px] text-ink-muted truncate">
            {stagesApplied.length > 0 ? stagesApplied.join(', ') : 'Ready'}
          </div>
        </div>
      </div>

      {/* Before / After Bar & Pricing Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-line text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor={modelSelectId} className="text-ink-muted font-medium">
            Pricing Assumption:
          </label>
          <select
            id={modelSelectId}
            value={pricingModel}
            onChange={(e) => onChangePricingModel(e.target.value)}
            className="bg-canvas-alt border border-line rounded-control px-2 py-1 text-xs text-ink font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {Object.entries(MODEL_PRICING).map(([key, item]) => (
              <option key={key} value={key}>
                {item.name} (${item.costPerMillion}/1M USD)
              </option>
            ))}
            <option value="custom">Custom rate ($/1M USD)</option>
          </select>

          {pricingModel === 'custom' && (
            <div className="inline-flex items-center gap-1">
              <label htmlFor={customPriceId} className="sr-only">
                Custom price per million tokens in USD
              </label>
              <input
                id={customPriceId}
                type="number"
                min="0"
                step="0.01"
                value={customPricePerMillion ?? ''}
                onChange={(e) => onChangeCustomPrice(e.target.value === '' ? null : Number(e.target.value))}
                placeholder="2.50"
                className="w-20 bg-canvas-alt border border-line rounded-control px-2 py-1 text-xs font-mono text-ink"
              />
              <span className="text-ink-muted">USD/1M</span>
            </div>
          )}

          <Badge tone={isExact ? 'success' : 'neutral'}>
            Tokenizer: {tokenizerLabel}
          </Badge>

          {rewriteCostUsd !== null && rewriteCostUsd > 0 && (
            <Badge tone="info">
              Est. Gemini rewrite call cost: {formatCost(rewriteCostUsd)}
            </Badge>
          )}
        </div>

        {/* Proportional Bar */}
        {origTokens > 0 && (
          <div className="flex items-center gap-2.5 min-w-[200px] flex-1 max-w-xs">
            <div
              className="h-2 flex-1 bg-canvas-alt border border-line rounded-full overflow-hidden flex"
              role="progressbar"
              aria-label="Token size comparison"
              aria-valuenow={Math.round(Math.max(0, Math.min(100, reductionPct)))}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                style={{ width: `${retainedWidth}%` }}
                className="bg-info transition-all duration-200"
                title={`Retained: ${compTokens} tokens`}
              />
              {savedWidth > 0 && (
                <div
                  style={{ width: `${savedWidth}%` }}
                  className="bg-accent transition-all duration-200"
                  title={`Saved: ${tokensSaved} tokens`}
                />
              )}
            </div>
            <span className="font-mono text-[11px] text-ink-secondary tabular-nums whitespace-nowrap">
              {formatPercent(reductionPct)}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
