import React, { useEffect, useRef } from 'react';
import { X, Keyboard } from 'lucide-react';
import Button from './Button';

export default function KeyboardShortcutsModal({ isOpen, onClose }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    else if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  const modKey = isMac ? '⌘' : 'Ctrl';

  const shortcuts = [
    { key: `${modKey} + K`, description: 'Open Command Palette' },
    { key: `${modKey} + Enter`, description: 'Run deterministic optimization in Workbench' },
    { key: `${modKey} + Shift + C`, description: 'Copy optimized output to clipboard' },
    { key: `${modKey} + Shift + F`, description: 'Toggle fullscreen editor focus mode' },
    { key: '?', description: 'Show Keyboard Shortcuts reference' },
    { key: 'Esc', description: 'Close active overlay or exit fullscreen' },
  ];

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="pd-shortcuts-title"
      className="pd-dialog max-w-md"
    >
      <div className="bg-surface border border-line rounded-modal w-full shadow-2xl overflow-hidden text-ink">
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <div className="flex items-center gap-2 font-display font-semibold text-sm">
            <Keyboard className="w-4 h-4 text-accent" aria-hidden="true" />
            <h2 id="pd-shortcuts-title">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="p-1.5 rounded-control text-ink-muted hover:text-ink hover:bg-elevated transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-2">
          {shortcuts.map((sc) => (
            <div
              key={sc.key}
              className="flex items-center justify-between gap-3 p-2.5 rounded-btn bg-canvas-alt border border-line text-xs"
            >
              <span className="text-ink-secondary font-medium">{sc.description}</span>
              <kbd className="px-2 py-0.5 rounded-control bg-surface text-ink font-mono text-[11px] font-medium border border-line whitespace-nowrap">
                {sc.key}
              </kbd>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 bg-canvas-alt border-t border-line text-right">
          <Button variant="primary" size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </dialog>
  );
}
