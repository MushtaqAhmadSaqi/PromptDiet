import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';

describe('PromptDiet App integration', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.pushState({}, '', '/');

    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('/api/health')) {
        return new Response(
          JSON.stringify({ status: 'healthy', version: '0.3.0', gemini_configured: false, storage_mode: 'sqlite' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (u.includes('/api/fixtures')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('/api/templates')) {
        return new Response(JSON.stringify({ templates: [], total: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.includes('/api/stats')) {
        return new Response(
          JSON.stringify({ total_runs: 0, total_tokens_saved: 0, total_cost_saved_usd: 0, avg_reduction_pct: 0 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 });
    });
  });

  it('renders landing hero and navigates to Workbench', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /Make every token count\./i })).toBeInTheDocument();

    const openButtons = screen.getAllByRole('button', { name: /Open Workbench/i });
    fireEvent.click(openButtons[0]);

    expect(await screen.findByLabelText(/Original input editor/i)).toBeInTheDocument();
  });

  it('switches modes and executes Safe JSON compression via local fallback', async () => {
    window.history.pushState({}, '', '/workbench');
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes('/api/compress')) {
        throw new TypeError('Network offline');
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    render(<App />);

    fireEvent.click(screen.getByRole('tab', { name: /JSON/i }));
    const editor = screen.getByLabelText(/Original input editor/i);
    fireEvent.change(editor, {
      target: { value: '{\n  "$schema": "x",\n  "name": "tool"\n}' },
    });

    fireEvent.click(screen.getByRole('button', { name: /^Optimize/i }));

    await waitFor(() => {
      expect(screen.getByText(/Lossless executable JSON/i)).toBeInTheDocument();
    });
  });

  it('toggles theme and opens Command Palette with Cmd+K', async () => {
    render(<App />);

    const themeBtn = screen.getByRole('button', { name: /Switch to light theme/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.classList.contains('light')).toBe(true);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByLabelText(/Search commands/i)).toBeInTheDocument();
  });

  it('surfaces backend HTTP 413 error clearly instead of showing fake success', async () => {
    window.history.pushState({}, '', '/workbench');
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes('/api/compress')) {
        return new Response(
          JSON.stringify({ error_code: 'payload_too_large', detail: 'Request payload exceeds maximum limit.' }),
          { status: 413, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    render(<App />);
    const editor = screen.getByLabelText(/Original input editor/i);
    fireEvent.change(editor, { target: { value: 'Some prompt content' } });
    fireEvent.click(screen.getByRole('button', { name: /^Optimize/i }));

    await waitFor(() => {
      expect(screen.getByText(/Optimization Request Failed \(HTTP 413\)/i)).toBeInTheDocument();
    });
  });
});
