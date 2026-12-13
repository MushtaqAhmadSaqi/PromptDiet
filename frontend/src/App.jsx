import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Braces,
  Copy,
  FileText,
  Keyboard,
  MessageSquareCode,
  Play,
  ShieldAlert,
  Sun,
  Terminal,
} from 'lucide-react';
import AppShell, { NAV_ROUTES } from './components/layout/AppShell';
import ErrorBoundary from './components/ui/ErrorBoundary';
import CommandPalette from './components/ui/CommandPalette';
import KeyboardShortcutsModal from './components/ui/KeyboardShortcutsModal';
import Toast from './components/ui/Toast';
import LandingPage from './features/landing/LandingPage';
import WorkbenchView from './features/workbench/WorkbenchView';
import TemplatesView from './features/templates/TemplatesView';
import AnalyticsView from './features/analytics/AnalyticsView';
import ApiDocsView from './features/docs/ApiDocsView';
import SettingsView from './features/settings/SettingsView';
import AboutView from './features/about/AboutView';
import { useTheme } from './hooks/useTheme';
import { useToast } from './hooks/useToast';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useUndoRedo } from './hooks/useUndoRedo';
import { useCompression } from './hooks/useCompression';
import { fetchHealth } from './services/apiClient';
import { FALLBACK_FIXTURES } from './lib/localEngine';

const VALID_PATHS = new Set(NAV_ROUTES.map((r) => r.path));

function normalizePath(pathname) {
  if (!pathname) return '/';
  const clean = pathname.replace(/\/+$/, '') || '/';
  return VALID_PATHS.has(clean) ? clean : '/';
}

export default function App() {
  const [currentPath, setCurrentPath] = useState(() =>
    normalizePath(typeof window !== 'undefined' ? window.location.pathname : '/')
  );

  const { themePreference, resolvedTheme, setThemePreference, toggleDarkLight } = useTheme();
  const { toasts, addToast, dismissToast } = useToast();

  const [defaultStrategy, setDefaultStrategy] = useLocalStorage('promptdiet_default_strategy', 'balanced');
  const [pricingModel, setPricingModel] = useLocalStorage('promptdiet_pricing_model', 'gpt-4o');
  const [customPricePerMillion, setCustomPricePerMillion] = useLocalStorage('promptdiet_custom_price', null);
  const [autoCompress, setAutoCompress] = useLocalStorage('promptdiet_auto_compress', true);
  const [telemetryEnabled, setTelemetryEnabled] = useLocalStorage('promptdiet_telemetry_enabled', true);

  const {
    value: content,
    setValue: setContent,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useUndoRedo('');

  const compression = useCompression({
    content,
    initialMode: 'prompt',
    defaultStrategy,
    pricingModel,
    customPricePerMillion,
    autoCompress,
    telemetryEnabled,
  });

  const [health, setHealth] = useState(null);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [quickSaveOpen, setQuickSaveOpen] = useState(false);

  const navigate = useCallback((path) => {
    const next = normalizePath(path);
    setCurrentPath(next);
    if (typeof window !== 'undefined' && window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => setCurrentPath(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then((data) => setHealth(data))
      .catch(() => setHealth(null));
    return () => controller.abort();
  }, []);

  const loadFixtureAndOpenWorkbench = useCallback(
    (fixture) => {
      if (!fixture) return;
      if (fixture.content_type === 'log') compression.setMode('log');
      else if (fixture.content_type === 'json') compression.setMode('json');
      else compression.setMode('cache');
      setContent(fixture.content);
      navigate('/workbench');
      addToast({ title: 'Demo Loaded', message: `Opened "${fixture.name}" in Workbench.`, type: 'info' });
    },
    [compression, setContent, navigate, addToast]
  );

  const loadTemplateIntoWorkbench = useCallback(
    (tpl) => {
      if (!tpl) return;
      if (tpl.content_type === 'log') compression.setMode('log');
      else if (tpl.content_type === 'json') compression.setMode('json');
      else compression.setMode('prompt');
      setContent(tpl.content);
      navigate('/workbench');
      addToast({ title: 'Template Loaded', message: `Loaded "${tpl.name}".`, type: 'info' });
    },
    [compression, setContent, navigate, addToast]
  );

  const copyOptimizedOutput = useCallback(async () => {
    const out = compression.compressedData?.compressed;
    if (!out) return;
    try {
      await navigator.clipboard.writeText(out);
      addToast({ title: 'Copied', message: 'Optimized output copied to clipboard.', type: 'success' });
    } catch {
      addToast({ title: 'Copy Failed', message: 'Clipboard access blocked.', type: 'error' });
    }
  }, [compression.compressedData, addToast]);

  const commands = useMemo(
    () => [
      ...NAV_ROUTES.map((r) => ({
        id: `nav-${r.path}`,
        label: `Go to ${r.label}`,
        group: 'Navigation',
        icon: r.icon,
        action: () => navigate(r.path),
      })),
      {
        id: 'mode-prompt',
        label: 'Mode: Prompt Optimizer',
        group: 'Workbench',
        icon: MessageSquareCode,
        action: () => {
          compression.setMode('prompt');
          navigate('/workbench');
        },
      },
      {
        id: 'mode-log',
        label: 'Mode: Build Log Compressor',
        group: 'Workbench',
        icon: FileText,
        action: () => {
          compression.setMode('log');
          navigate('/workbench');
        },
      },
      {
        id: 'mode-json',
        label: 'Mode: JSON & MCP Optimizer',
        group: 'Workbench',
        icon: Braces,
        action: () => {
          compression.setMode('json');
          navigate('/workbench');
        },
      },
      {
        id: 'mode-cache',
        label: 'Mode: KV-Cache Auditor',
        group: 'Workbench',
        icon: ShieldAlert,
        action: () => {
          compression.setMode('cache');
          navigate('/workbench');
        },
      },
      ...FALLBACK_FIXTURES.map((f) => ({
        id: `fixture-${f.id}`,
        label: `Load Demo: ${f.name}`,
        group: 'Fixtures',
        icon: Play,
        action: () => loadFixtureAndOpenWorkbench(f),
      })),
      {
        id: 'action-optimize',
        label: 'Run Deterministic Optimization',
        group: 'Actions',
        shortcut: '⌘↵',
        icon: Terminal,
        action: () => {
          navigate('/workbench');
          compression.runOptimizeNow();
        },
      },
      {
        id: 'action-copy',
        label: 'Copy Optimized Output',
        group: 'Actions',
        shortcut: '⌘⇧C',
        icon: Copy,
        action: copyOptimizedOutput,
      },
      {
        id: 'action-save-tpl',
        label: 'Save Input as Template',
        group: 'Actions',
        icon: Bookmark,
        action: () => {
          navigate('/workbench');
          setQuickSaveOpen(true);
        },
      },
      {
        id: 'action-theme',
        label: `Switch Theme (Current: ${resolvedTheme})`,
        group: 'Preferences',
        icon: Sun,
        action: toggleDarkLight,
      },
      {
        id: 'action-shortcuts',
        label: 'Open Keyboard Shortcuts',
        group: 'Help',
        shortcut: '?',
        icon: Keyboard,
        action: () => setIsShortcutsOpen(true),
      },
    ],
    [
      navigate,
      compression,
      loadFixtureAndOpenWorkbench,
      copyOptimizedOutput,
      resolvedTheme,
      toggleDarkLight,
    ]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const tag = (e.target?.tagName || '').toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsPaletteOpen((prev) => !prev);
      } else if (mod && e.key === 'Enter' && currentPath === '/workbench') {
        e.preventDefault();
        compression.runOptimizeNow();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copyOptimizedOutput();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'f' && currentPath === '/workbench') {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      } else if (!mod && !isTyping && e.key === '?') {
        e.preventDefault();
        setIsShortcutsOpen(true);
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPath, compression, copyOptimizedOutput, isFullscreen]);

  return (
    <AppShell
      currentPath={currentPath}
      onNavigate={navigate}
      themePreference={themePreference}
      onThemeChange={setThemePreference}
      engineMode={compression.engineMode}
      onOpenCommandPalette={() => setIsPaletteOpen(true)}
      onOpenShortcuts={() => setIsShortcutsOpen(true)}
    >
      <ErrorBoundary onReset={() => navigate('/')}>
        {currentPath === '/' && (
          <LandingPage
            onOpenWorkbench={() => navigate('/workbench')}
            onLoadFixtureInWorkbench={loadFixtureAndOpenWorkbench}
            onOpenDocs={() => navigate('/docs')}
          />
        )}

        {currentPath === '/workbench' && (
          <WorkbenchView
            content={content}
            onChangeContent={setContent}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={undo}
            onRedo={redo}
            compression={compression}
            pricingModel={pricingModel}
            onChangePricingModel={setPricingModel}
            customPricePerMillion={customPricePerMillion}
            onChangeCustomPrice={setCustomPricePerMillion}
            telemetryEnabled={telemetryEnabled}
            health={health}
            onNotify={addToast}
            onSavedTemplate={() => {}}
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen((p) => !p)}
            quickSaveOpen={quickSaveOpen}
            onSetQuickSaveOpen={setQuickSaveOpen}
          />
        )}

        {currentPath === '/templates' && (
          <TemplatesView
            onLoadIntoWorkbench={loadTemplateIntoWorkbench}
            onNotify={addToast}
            engineMode={compression.engineMode}
            health={health}
          />
        )}

        {currentPath === '/analytics' && (
          <AnalyticsView
            pricingModel={pricingModel}
            customPricePerMillion={customPricePerMillion}
            telemetryEnabled={telemetryEnabled}
            onToggleTelemetry={setTelemetryEnabled}
            onOpenWorkbench={() => navigate('/workbench')}
            onNotify={addToast}
          />
        )}

        {currentPath === '/docs' && (
          <ApiDocsView health={health} engineMode={compression.engineMode} />
        )}

        {currentPath === '/settings' && (
          <SettingsView
            themePreference={themePreference}
            onThemeChange={setThemePreference}
            defaultStrategy={defaultStrategy}
            onChangeDefaultStrategy={setDefaultStrategy}
            pricingModel={pricingModel}
            onChangePricingModel={setPricingModel}
            customPricePerMillion={customPricePerMillion}
            onChangeCustomPrice={setCustomPricePerMillion}
            autoCompress={autoCompress}
            onToggleAutoCompress={setAutoCompress}
            telemetryEnabled={telemetryEnabled}
            onToggleTelemetry={setTelemetryEnabled}
            onNotify={addToast}
          />
        )}

        {currentPath === '/about' && (
          <AboutView onOpenWorkbench={() => navigate('/workbench')} />
        )}
      </ErrorBoundary>

      <CommandPalette
        isOpen={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        commands={commands}
      />

      <KeyboardShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      <Toast toasts={toasts} onDismiss={dismissToast} />
    </AppShell>
  );
}
