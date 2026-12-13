import React from 'react';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';

const ICONS = {
  success: <CheckCircle2 className="w-4 h-4 text-success flex-shrink-0" aria-hidden="true" />,
  error: <AlertCircle className="w-4 h-4 text-danger flex-shrink-0" aria-hidden="true" />,
  warning: <AlertTriangle className="w-4 h-4 text-warning flex-shrink-0" aria-hidden="true" />,
  info: <Info className="w-4 h-4 text-info flex-shrink-0" aria-hidden="true" />,
};

const BORDER_STYLES = {
  success: 'border-success/40',
  error: 'border-danger/40',
  warning: 'border-warning/40',
  info: 'border-line',
};

export default function Toast({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const type = toast.type || 'info';
        return (
          <div
            key={toast.id}
            role="status"
            className={`pd-toast-enter pd-glass pointer-events-auto flex items-start justify-between gap-3 p-3.5 rounded-card border shadow-lg ${BORDER_STYLES[type] || BORDER_STYLES.info}`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {ICONS[type] || ICONS.info}
              <div className="text-xs leading-relaxed min-w-0">
                {toast.title && <div className="font-semibold text-ink mb-0.5">{toast.title}</div>}
                <div className="text-ink-secondary break-words">{toast.message}</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="text-ink-muted hover:text-ink p-0.5 rounded-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
