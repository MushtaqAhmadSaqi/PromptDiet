import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Check, Info, MapPin, ShieldCheck, X } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import { previewCacheRelocation } from '../../services/apiClient';
import { previewCacheRelocationLocal } from '../../lib/localEngine';
import { buildDiffModel } from '../../lib/diffEngine';

const SEVERITY_TONE = {
  high: 'danger',
  medium: 'warning',
  low: 'info',
};

export default function CacheAuditPanel({
  content,
  violations = [],
  linesScanned = 0,
  prefixRatio = 0.2,
  onJumpToLine,
  onApplyRelocation,
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (previewOpen && !dialog.open) dialog.showModal();
    else if (!previewOpen && dialog.open) dialog.close();
  }, [previewOpen]);

  const handleOpenPreview = async () => {
    setIsPreviewLoading(true);
    setPreviewOpen(true);
    try {
      const res = await previewCacheRelocation({ content, prefixRatio });
      setPreviewData(res);
    } catch {
      setPreviewData(previewCacheRelocationLocal(content, prefixRatio));
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const diffOps = previewData
    ? buildDiffModel(previewData.original, previewData.relocated).ops
    : [];

  return (
    <section
      aria-label="KV-Cache prefix analysis"
      className="bg-surface border border-line rounded-panel p-3.5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {violations.length > 0 ? (
            <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0" aria-hidden="true" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-success flex-shrink-0" aria-hidden="true" />
          )}
          <h3 className="font-display font-semibold text-xs text-ink">
            KV-Cache Prefix Audit ({violations.length} finding{violations.length === 1 ? '' : 's'})
          </h3>
          {linesScanned > 0 && (
            <Badge tone="neutral">Scanned first {linesScanned} lines</Badge>
          )}
        </div>

        {violations.length > 0 && onApplyRelocation && (
          <Button variant="secondary" size="xs" onClick={handleOpenPreview}>
            <span>Preview Relocation to Suffix</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </Button>
        )}
      </div>

      <p className="text-[11px] text-ink-muted leading-relaxed">
        Flags dynamic values detected in the prompt prefix. Provider prompt-cache eligibility and
        latency impact vary across vendors and models (minimum prefix thresholds apply); this panel
        identifies volatile prefix tokens rather than measuring live provider cache hits.
      </p>

      {violations.length === 0 ? (
        <div className="px-3 py-2.5 rounded-btn bg-[var(--success-soft)] border border-success/25 text-xs text-success">
          No volatile timestamps, UUIDs, session IDs, or runtime clock expressions found in the scanned prefix window.
        </div>
      ) : (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {violations.map((v, idx) => (
            <div
              key={`${v.line_number}-${v.column}-${idx}`}
              className="p-2.5 rounded-btn bg-canvas-alt border border-line space-y-1.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onJumpToLine?.(v.line_number, v.column)}
                    title={`Jump to line ${v.line_number}, column ${v.column}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-control bg-surface border border-line hover:border-accent font-mono text-[11px] font-semibold text-ink tabular-nums transition-colors"
                  >
                    <MapPin className="w-3 h-3 text-accent" aria-hidden="true" />
                    L{v.line_number}:C{v.column}
                  </button>
                  <Badge tone={SEVERITY_TONE[v.severity] || 'warning'}>
                    {(v.severity || 'high').toUpperCase()}
                  </Badge>
                  <span className="font-medium text-ink">{v.category || v.pattern_name}</span>
                  <code className="px-1.5 py-0.5 rounded-control bg-surface border border-line font-mono text-[11px] text-ink break-all">
                    {v.matched_text}
                  </code>
                </div>
              </div>

              {v.explanation && (
                <p className="text-[11px] text-ink-secondary">{v.explanation}</p>
              )}

              <div className="flex items-start gap-1.5 text-[11px] text-ink-muted">
                <Info className="w-3.5 h-3.5 text-info flex-shrink-0 mt-0.5" aria-hidden="true" />
                <span>{v.suggestion}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Non-Destructive Suffix Relocation Preview Dialog */}
      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setPreviewOpen(false);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) setPreviewOpen(false);
        }}
        aria-labelledby="pd-relocation-title"
        className="pd-dialog max-w-2xl"
      >
        <div className="bg-surface border border-line rounded-modal shadow-2xl overflow-hidden text-ink">
          <div className="flex items-center justify-between px-5 py-4 border-b border-line">
            <div>
              <h3 id="pd-relocation-title" className="font-display font-semibold text-sm">
                Preview Suffix Relocation
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Review the proposed change before modifying your prompt input.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              aria-label="Close relocation preview"
              className="p-1.5 rounded-control text-ink-muted hover:text-ink hover:bg-elevated"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="p-4 max-h-[55vh] overflow-auto font-mono text-xs leading-[1.6] bg-canvas-alt space-y-0.5">
            {isPreviewLoading ? (
              <div className="py-8 text-center text-ink-muted font-sans">Generating diff preview...</div>
            ) : (
              diffOps.map((op, i) => (
                <div
                  key={i}
                  className={`px-2 py-0.5 rounded-sm whitespace-pre-wrap break-all ${
                    op.type === 'add'
                      ? 'bg-[var(--success-soft)] text-ink border-l-2 border-success'
                      : op.type === 'del'
                      ? 'bg-[var(--error-soft)] text-ink border-l-2 border-danger'
                      : 'text-ink-secondary'
                  }`}
                >
                  <span className="inline-block w-4 font-bold select-none">
                    {op.type === 'add' ? '+' : op.type === 'del' ? '-' : ' '}
                  </span>
                  {op.text}
                </div>
              ))
            )}
          </div>

          <div className="px-5 py-3 bg-surface border-t border-line flex items-center justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setPreviewOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!previewData?.relocated || isPreviewLoading}
              onClick={() => {
                if (previewData?.relocated) {
                  onApplyRelocation(previewData.relocated, previewData.relocated_line_count);
                }
                setPreviewOpen(false);
              }}
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Apply Relocation ({previewData?.relocated_line_count ?? 0} lines)</span>
            </Button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
