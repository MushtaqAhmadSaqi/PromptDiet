import React, { useEffect, useState } from 'react';
import { BarChart3, Trash2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { clearBackendStats, fetchStats } from '../../services/apiClient';
import { clearLocalAnalytics, getLocalAnalyticsSummary } from '../../lib/localAnalytics';
import { calculateSignedCostDelta, resolveModelRate } from '../../lib/pricing';
import { formatCost, formatMs, formatPercent, formatTokens } from '../../lib/formatters';

export default function AnalyticsView({
  pricingModel,
  customPricePerMillion,
  telemetryEnabled,
  onToggleTelemetry,
  onOpenWorkbench,
  onNotify,
}) {
  const [source, setSource] = useState('local'); // 'local' | 'backend'
  const [localStats, setLocalStats] = useState(() => getLocalAnalyticsSummary());
  const [backendStats, setBackendStats] = useState(null);
  const [backendError, setBackendError] = useState(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const loadBackend = () => {
    setBackendError(null);
    fetchStats()
      .then((data) => setBackendStats(data))
      .catch((err) => setBackendError(err?.message || 'Backend stats unavailable.'));
  };

  useEffect(() => {
    setLocalStats(getLocalAnalyticsSummary());
    loadBackend();
  }, []);

  const active = source === 'backend' ? backendStats : localStats;
  const rate = resolveModelRate(pricingModel, customPricePerMillion);
  const estCumulativeCost = active
    ? calculateSignedCostDelta(active.total_tokens_saved || 0, pricingModel, customPricePerMillion)
    : 0;

  const recentRuns = active?.recent_runs || [];
  const maxOrig = Math.max(1, ...recentRuns.map((r) => r.original_tokens || 1));

  const handleClear = async () => {
    if (source === 'local') {
      clearLocalAnalytics();
      setLocalStats(getLocalAnalyticsSummary());
      onNotify?.({ title: 'History Cleared', message: 'Browser-local analytics cleared.', type: 'info' });
    } else {
      try {
        await clearBackendStats();
        loadBackend();
        onNotify?.({ title: 'Backend History Cleared', message: 'SQLite workspace runs deleted.', type: 'info' });
      } catch (err) {
        onNotify?.({ title: 'Clear Failed', message: err.message, type: 'error' });
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-semibold text-xl text-ink">Compression Analytics</h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            Measured telemetry from your actual optimization runs—no synthetic metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Telemetry source" className="inline-flex p-0.5 rounded-btn pd-liquid-control text-xs">
            <button
              type="button"
              aria-pressed={source === 'local'}
              onClick={() => setSource('local')}
              className={`px-2.5 py-1 rounded-control font-medium ${
                source === 'local' ? 'bg-surface text-ink border border-line' : 'text-ink-muted'
              }`}
            >
              This Browser (Local)
            </button>
            <button
              type="button"
              aria-pressed={source === 'backend'}
              onClick={() => {
                setSource('backend');
                loadBackend();
              }}
              className={`px-2.5 py-1 rounded-control font-medium ${
                source === 'backend' ? 'bg-surface text-ink border border-line' : 'text-ink-muted'
              }`}
            >
              Backend Telemetry
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-btn bg-surface border border-line text-xs text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={telemetryEnabled}
              onChange={(e) => onToggleTelemetry(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>Record runs</span>
          </label>

          <Button
            variant="danger"
            size="sm"
            onClick={() => setConfirmClearOpen(true)}
            disabled={!active || active.total_runs === 0}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear History</span>
          </Button>
        </div>
      </div>

      {source === 'backend' && backendError ? (
        <div className="p-4 rounded-card bg-surface border border-line text-xs text-ink-secondary">
          {backendError} Switch to <strong>This Browser (Local)</strong> to view device-local telemetry.
        </div>
      ) : !active || active.total_runs === 0 ? (
        <div className="bg-surface border border-dashed border-line rounded-card p-12 text-center space-y-3">
          <BarChart3 className="w-7 h-7 text-ink-muted mx-auto" aria-hidden="true" />
          <h2 className="font-display font-semibold text-sm text-ink">No recorded runs yet</h2>
          <p className="text-xs text-ink-muted max-w-md mx-auto">
            Run a build log, JSON schema, or prompt optimization in the Workbench to populate real historical telemetry here.
          </p>
          <Button variant="primary" size="sm" onClick={onOpenWorkbench}>
            Open Workbench
          </Button>
        </div>
      ) : (
        <>
          {/* Summary Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="bg-surface border border-line rounded-panel p-3.5">
              <div className="text-[11px] text-ink-muted">Total Operations</div>
              <div className="mt-1 text-xl font-mono font-semibold text-ink tabular-nums">
                {formatTokens(active.total_runs)}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-panel p-3.5">
              <div className="text-[11px] text-ink-muted">Tokens Processed</div>
              <div className="mt-1 text-xl font-mono font-semibold text-ink tabular-nums">
                {formatTokens(active.total_original_tokens)}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-panel p-3.5">
              <div className="text-[11px] text-ink-muted">Net Tokens Saved</div>
              <div className="mt-1 text-xl font-mono font-semibold text-accent tabular-nums">
                {formatTokens(active.total_tokens_saved)}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-panel p-3.5">
              <div className="text-[11px] text-ink-muted">Average Reduction</div>
              <div className="mt-1 text-xl font-mono font-semibold text-success tabular-nums">
                {formatPercent(active.avg_reduction_pct)}
              </div>
            </div>
            <div className="bg-surface border border-line rounded-panel p-3.5">
              <div className="text-[11px] text-ink-muted">Hypothetical Savings</div>
              <div className="mt-1 text-xl font-mono font-semibold text-ink tabular-nums">
                {formatCost(estCumulativeCost)}
              </div>
              <div className="text-[10px] text-ink-muted truncate">@ {rate.name}</div>
            </div>
            <div className="bg-surface border border-line rounded-panel p-3.5">
              <div className="text-[11px] text-ink-muted">Avg Processing Time</div>
              <div className="mt-1 text-xl font-mono font-semibold text-ink tabular-nums">
                {formatMs(active.avg_processing_time_ms)}
              </div>
              <div className="text-[10px] text-ink-muted">
                Top mode: {active.most_used_mode || '—'}
              </div>
            </div>
          </div>

          {/* Activity Chart + Mode Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 bg-surface border border-line rounded-panel p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <h2 className="font-display font-semibold text-ink">
                  Recent Compression Activity (Last {recentRuns.length} runs)
                </h2>
                <Badge tone="neutral">
                  {source === 'local' ? 'Device-local storage' : 'Backend database'}
                </Badge>
              </div>
              <div className="h-44 flex items-end gap-1.5 pt-4 border-b border-line pb-2">
                {recentRuns.map((run, idx) => {
                  const origH = Math.max(8, Math.round(((run.original_tokens || 0) / maxOrig) * 100));
                  const compH = Math.max(4, Math.round(((run.compressed_tokens || 0) / maxOrig) * 100));
                  return (
                    <div
                      key={run.id || idx}
                      className="flex-1 h-full flex items-end justify-center gap-0.5 group"
                      title={`${run.content_type}: ${run.original_tokens} → ${run.compressed_tokens} tok (${run.token_reduction_pct}%)`}
                    >
                      <div
                        style={{ height: `${origH}%` }}
                        className="w-2/5 bg-elevated rounded-t-sm"
                      />
                      <div
                        style={{ height: `${compH}%` }}
                        className="w-2/5 bg-accent rounded-t-sm"
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center gap-4 text-[11px] text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-elevated border border-line" />
                  Original tokens
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-accent" />
                  Optimized tokens
                </span>
              </div>
            </div>

            <div className="lg:col-span-5 bg-surface border border-line rounded-panel p-4 space-y-3">
              <h2 className="font-display font-semibold text-xs text-ink">By Content Type</h2>
              <div className="space-y-2.5">
                {(active.by_content_type || []).map((item) => (
                  <div
                    key={item.content_type}
                    className="p-2.5 rounded-btn bg-canvas-alt border border-line text-xs flex items-center justify-between gap-2 tabular-nums"
                  >
                    <div>
                      <span className="font-semibold uppercase text-ink">{item.content_type}</span>
                      <span className="text-ink-muted ml-2 font-mono">{item.runs} runs</span>
                    </div>
                    <div className="text-right font-mono">
                      <span className="text-accent font-semibold">
                        {formatTokens(item.tokens_saved)} saved
                      </span>
                      <span className="text-ink-muted ml-2">
                        ({formatPercent(item.avg_reduction_pct)} avg)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        isOpen={confirmClearOpen}
        title="Clear Analytics History"
        message={`This will permanently remove all recorded compression runs from ${
          source === 'local' ? 'this browser' : 'the backend workspace database'
        }.`}
        confirmLabel="Clear History"
        onConfirm={handleClear}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
