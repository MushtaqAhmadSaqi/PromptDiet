import { useState, useEffect, useCallback } from 'react';

const THEME_KEY = 'promptdiet_theme';

function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function useTheme() {
  const [preference, setPreference] = useState(() => {
    try {
      return window.localStorage.getItem(THEME_KEY) || 'dark';
    } catch {
      return 'dark';
    }
  });

  const [resolvedTheme, setResolvedTheme] = useState(() => resolveTheme(preference));

  const applyTheme = useCallback((nextPref) => {
    const resolved = resolveTheme(nextPref);
    setResolvedTheme(resolved);
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.remove('dark', 'light');
      root.classList.add(resolved);
    }
  }, []);

  useEffect(() => {
    applyTheme(preference);
    try {
      window.localStorage.setItem(THEME_KEY, preference);
    } catch {
      // ignore storage errors
    }

    if (preference !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyTheme('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [preference, applyTheme]);

  const toggleDarkLight = useCallback(() => {
    setPreference((prev) => (resolveTheme(prev) === 'dark' ? 'light' : 'dark'));
  }, []);

  return {
    themePreference: preference,
    resolvedTheme,
    setThemePreference: setPreference,
    toggleDarkLight,
  };
}
