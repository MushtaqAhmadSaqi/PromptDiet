import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft, X } from 'lucide-react';

export default function CommandPalette({ isOpen, onClose, commands = [] }) {
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        (cmd.group && cmd.group.toLowerCase().includes(q)) ||
        (cmd.keywords && cmd.keywords.toLowerCase().includes(q))
    );
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const runSelected = (cmd) => {
    if (!cmd) return;
    onClose();
    cmd.action();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      runSelected(filtered[selectedIndex]);
    }
  };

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
      aria-label="Command palette"
      className="pd-dialog max-w-xl"
    >
      <div
        onKeyDown={handleKeyDown}
        className="pd-glass border border-line rounded-modal shadow-2xl overflow-hidden text-ink"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-line">
          <Search className="w-4 h-4 text-ink-muted flex-shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, route, mode, or fixture..."
            aria-label="Search commands"
            className="flex-1 bg-transparent text-sm text-ink placeholder-ink-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 rounded-control text-ink-muted hover:text-ink hover:bg-elevated"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-0.5" role="listbox">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted">
              No matching commands found.
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const Icon = cmd.icon;
              const selected = idx === selectedIndex;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => runSelected(cmd)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-btn text-left text-xs transition-colors ${
                    selected
                      ? 'bg-[var(--accent-soft)] text-ink border border-[var(--accent-border)]'
                      : 'text-ink-secondary hover:bg-elevated border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {Icon && <Icon className="w-3.5 h-3.5 text-accent flex-shrink-0" aria-hidden="true" />}
                    <span className="font-medium text-ink truncate">{cmd.label}</span>
                    {cmd.group && (
                      <span className="text-[10px] text-ink-muted uppercase tracking-wider">
                        {cmd.group}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {cmd.shortcut && (
                      <kbd className="px-1.5 py-0.5 rounded-control bg-canvas-alt border border-line font-mono text-[10px] text-ink-muted">
                        {cmd.shortcut}
                      </kbd>
                    )}
                    {selected && <CornerDownLeft className="w-3 h-3 text-accent" aria-hidden="true" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-canvas-alt border-t border-line flex items-center justify-between text-[11px] text-ink-muted">
          <span>Use ↑↓ to navigate, Enter to run</span>
          <span>Esc to close</span>
        </div>
      </div>
    </dialog>
  );
}
