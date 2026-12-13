import React from 'react';
import clsx from 'clsx';

const TONES = {
  neutral: 'bg-canvas-alt text-ink-secondary border-line',
  accent: 'bg-[var(--accent-soft)] text-accent border-[var(--accent-border)]',
  success: 'bg-[var(--success-soft)] text-success border-success/30',
  warning: 'bg-[var(--warning-soft)] text-warning border-warning/30',
  danger: 'bg-[var(--error-soft)] text-danger border-danger/30',
  info: 'bg-[var(--info-soft)] text-info border-info/30',
};

export default function Badge({ tone = 'neutral', className = '', children }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-control border whitespace-nowrap',
        TONES[tone] || TONES.neutral,
        className
      )}
    >
      {children}
    </span>
  );
}
