import React from 'react';
import clsx from 'clsx';

const VARIANTS = {
  primary:
    'bg-accent text-accent-fg hover:bg-accent-hover border border-transparent font-semibold shadow-sm',
  secondary:
    'bg-surface hover:bg-elevated text-ink border border-line font-medium',
  ghost:
    'bg-transparent hover:bg-elevated text-ink-secondary hover:text-ink border border-transparent font-medium',
  danger:
    'bg-[var(--error-soft)] hover:opacity-90 text-danger border border-danger/30 font-medium',
};

const SIZES = {
  xs: 'px-2 py-1 text-xs rounded-control gap-1',
  sm: 'px-2.5 py-1.5 text-xs rounded-btn gap-1.5',
  md: 'px-3.5 py-2 text-sm rounded-btn gap-2',
};

export default function Button({
  variant = 'secondary',
  size = 'sm',
  type = 'button',
  className = '',
  children,
  ...props
}) {
  return (
    <button
      type={type}
      className={clsx(
        'inline-flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-canvas disabled:opacity-40 disabled:pointer-events-none cursor-pointer',
        VARIANTS[variant] || VARIANTS.secondary,
        SIZES[size] || SIZES.sm,
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
