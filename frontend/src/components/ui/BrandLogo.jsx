import React from 'react';

export function BrandMark({ size = 24, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="32" height="32" rx="7" className="fill-elevated stroke-line" strokeWidth="1" />
      <rect x="6" y="7" width="20" height="2.6" rx="1.3" className="fill-ink-secondary" />
      <rect x="8.5" y="12.2" width="15" height="2.6" rx="1.3" className="fill-ink" />
      <rect x="11" y="17.4" width="10" height="2.6" rx="1.3" className="fill-accent" />
      <rect x="13.5" y="22.6" width="5" height="2.6" rx="1.3" className="fill-accent" />
    </svg>
  );
}

export function GitHubIcon({ size = 16, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.64 3.01 8.58 7.18 9.97.52.1.72-.23.72-.5 0-.25-.01-1.08-.01-1.96-2.92.63-3.54-1.24-3.54-1.24-.48-1.21-1.17-1.53-1.17-1.53-.95-.65.07-.64.07-.64 1.06.07 1.61 1.09 1.61 1.09.94 1.61 2.46 1.14 3.06.87.09-.68.37-1.14.67-1.4-2.33-.27-4.78-1.17-4.78-5.19 0-1.15.41-2.08 1.08-2.82-.11-.26-.47-1.33.1-2.78 0 0 .88-.28 2.89 1.08a10.02 10.02 0 0 1 5.26 0c2.01-1.36 2.89-1.08 2.89-1.08.57 1.45.21 2.52.1 2.78.67.74 1.08 1.67 1.08 2.82 0 4.03-2.46 4.92-4.8 5.18.38.33.72.97.72 1.96 0 1.42-.01 2.56-.01 2.91 0 .28.19.61.73.5A10.51 10.51 0 0 0 22.5 12c0-5.8-4.7-10.5-10.5-10.5Z" />
    </svg>
  );
}

export default function BrandLogo({ showTag = false, size = 26 }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <BrandMark size={size} />
      <span className="font-display font-semibold tracking-tight text-ink text-base leading-none">
        PromptDiet
      </span>
      {showTag && (
        <span className="hidden sm:inline-block text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-control border border-line bg-canvas-alt text-ink-secondary">
          Workbench
        </span>
      )}
    </span>
  );
}
