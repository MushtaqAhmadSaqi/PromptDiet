import React, { useId } from 'react';
import { Sparkles, Loader2, Cloud, Cpu, X } from 'lucide-react';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';

export default function GeminiRewriteBar({
  style,
  onChangeStyle,
  onRewrite,
  isRewriting,
  disabled,
  geminiConfigured = false,
  geminiModel = 'gemini-2.5-flash-lite',
  rewriteNotice,
  onDismissNotice,
}) {
  const styleId = useId();

  return (
    <div className="space-y-2">
      <div className="bg-surface border border-line rounded-panel px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-ink">Stage 3 · Prompt Rewriter</span>
          {geminiConfigured ? (
            <Badge tone="info">
              <Cloud className="w-3 h-3" aria-hidden="true" />
              Sends prompt to Google Gemini ({geminiModel}) on click
            </Badge>
          ) : (
            <Badge tone="neutral">
              <Cpu className="w-3 h-3" aria-hidden="true" />
              Offline deterministic rules (no Gemini API key configured)
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={styleId} className="sr-only">
            Rewrite constraint format
          </label>
          <select
            id={styleId}
            value={style}
            onChange={(e) => onChangeStyle(e.target.value)}
            className="bg-canvas-alt border border-line rounded-control px-2.5 py-1.5 text-xs text-ink font-medium cursor-pointer"
          >
            <option value="pipe_delimited">Pipe Delimited (Key: Val | ...)</option>
            <option value="bullet">Bullet Constraints (- Rule)</option>
            <option value="minimal">Minimal Semicolon</option>
          </select>

          <Button
            variant="primary"
            size="sm"
            onClick={onRewrite}
            disabled={disabled || isRewriting}
          >
            {isRewriting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>Rewriting...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{geminiConfigured ? 'Rewrite with Gemini' : 'Rewrite Locally'}</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {rewriteNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-btn bg-[var(--info-soft)] border border-info/30 text-xs text-ink"
        >
          <span>{rewriteNotice}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Dismiss rewrite status"
            className="p-1 rounded-control text-ink-muted hover:text-ink"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
