import React, { useState } from 'react';
import {
  Terminal,
  Bookmark,
  BarChart3,
  BookOpen,
  Settings,
  Info,
  Home,
  Search,
  Menu,
  X,
  ArrowRight,
  Keyboard,
} from 'lucide-react';
import BrandLogo, { GitHubIcon } from '../ui/BrandLogo';
import ThemeSwitcher from '../ui/ThemeSwitcher';
import Button from '../ui/Button';

export const NAV_ROUTES = [
  { path: '/', label: 'Overview', icon: Home },
  { path: '/workbench', label: 'Workbench', icon: Terminal },
  { path: '/templates', label: 'Templates', icon: Bookmark },
  { path: '/analytics', label: 'Analytics', icon: BarChart3 },
  { path: '/docs', label: 'API Docs', icon: BookOpen },
  { path: '/settings', label: 'Settings', icon: Settings },
  { path: '/about', label: 'About', icon: Info },
];

export default function AppShell({
  currentPath,
  onNavigate,
  themePreference,
  onThemeChange,
  engineMode = 'fastapi',
  onOpenCommandPalette,
  onOpenShortcuts,
  children,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigate = (path) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-line pd-glass">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Left: Brand + Primary Nav */}
          <div className="flex items-center gap-6 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-btn"
              aria-label="PromptDiet home"
            >
              <BrandLogo showTag={currentPath === '/workbench'} />
            </button>

            <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-1">
              {NAV_ROUTES.map(({ path, label }) => {
                const active = currentPath === path;
                return (
                  <button
                    key={path}
                    type="button"
                    onClick={() => navigate(path)}
                    aria-current={active ? 'page' : undefined}
                    className={`px-2.5 py-1.5 rounded-control text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      active
                        ? 'bg-[var(--accent-soft)] text-ink border border-[var(--accent-border)]'
                        : 'text-ink-secondary hover:text-ink hover:bg-elevated border border-transparent'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="hidden sm:inline-flex items-center gap-2 px-2.5 py-1.5 rounded-btn bg-surface hover:bg-elevated border border-line text-xs text-ink-secondary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              aria-label="Open command palette"
            >
              <Search className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
              <span className="hidden md:inline">Commands</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded-control bg-canvas-alt border border-line text-ink-muted">
                ⌘K
              </kbd>
            </button>

            <div
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-btn bg-surface border border-line text-[11px] text-ink-secondary"
              title={
                engineMode === 'fastapi'
                  ? 'Connected to FastAPI backend'
                  : 'Running browser-local deterministic fallback engine'
              }
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  engineMode === 'fastapi' ? 'bg-success' : 'bg-warning'
                }`}
              />
              <span className="font-mono">{engineMode === 'fastapi' ? 'FastAPI' : 'Local JS'}</span>
            </div>

            <a
              href="https://github.com/MushtaqAhmadSaqi/PromptDiet"
              target="_blank"
              rel="noreferrer"
              aria-label="PromptDiet GitHub repository"
              title="GitHub Repository"
              className="hidden sm:inline-flex p-1.5 rounded-btn bg-surface hover:bg-elevated border border-line text-ink-secondary hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <GitHubIcon size={16} />
            </a>

            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden md:inline-flex p-1.5 rounded-btn bg-surface hover:bg-elevated border border-line text-ink-secondary hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" />
            </button>

            <ThemeSwitcher preference={themePreference} onChange={onThemeChange} compact />

            {currentPath !== '/workbench' && (
              <Button variant="primary" size="sm" onClick={() => navigate('/workbench')}>
                <span>Open Workbench</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-1.5 rounded-btn bg-surface border border-line text-ink-secondary hover:text-ink"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="lg:hidden border-t border-line bg-surface px-4 py-3 space-y-1"
          >
            {NAV_ROUTES.map(({ path, label, icon: Icon }) => {
              const active = currentPath === path;
              return (
                <button
                  key={path}
                  type="button"
                  onClick={() => navigate(path)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-btn text-xs font-medium ${
                    active
                      ? 'bg-[var(--accent-soft)] text-ink border border-[var(--accent-border)]'
                      : 'text-ink-secondary hover:bg-elevated'
                  }`}
                >
                  <Icon className="w-4 h-4 text-accent" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
        {children}
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-line bg-canvas-alt py-4 text-xs text-ink-muted">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold text-ink">PromptDiet</span>
            <span>·</span>
            <span>Make every token count.</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/docs')}
              className="hover:text-ink transition-colors"
            >
              API Docs
            </button>
            <button
              type="button"
              onClick={() => navigate('/about')}
              className="hover:text-ink transition-colors"
            >
              Privacy &amp; Limitations
            </button>
            <a
              href="https://github.com/MushtaqAhmadSaqi/PromptDiet"
              target="_blank"
              rel="noreferrer"
              className="hover:text-ink transition-colors"
            >
              GitHub
            </a>
            <span>MIT License</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
