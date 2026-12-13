import React from 'react';
import Button from '../../components/ui/Button';
import { GitHubIcon } from '../../components/ui/BrandLogo';

export default function AboutView({ onOpenWorkbench }) {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display font-semibold text-xl text-ink">About PromptDiet</h1>
        <p className="text-xs text-ink-secondary mt-0.5">
          Created by Mushtaq Ahmad Saqi · Open-source MIT License
        </p>
      </div>

      <section className="bg-surface border border-line rounded-card p-5 space-y-3 text-xs text-ink-secondary leading-relaxed">
        <h2 className="font-display font-semibold text-sm text-ink">Purpose</h2>
        <p>
          PromptDiet is an AI context engineering and token optimization workbench built for developers,
          prompt engineers, and teams working with agentic coding workflows and MCP tool definitions.
        </p>
        <p>
          Instead of sending raw 400-line build logs or bloated JSON tool schemas straight to an LLM,
          PromptDiet runs fast, transparent, deterministic reductions first and reserves optional LLM
          rewriting strictly for explicit user-triggered prose compression.
        </p>
      </section>

      <section className="bg-surface border border-line rounded-card p-5 space-y-3 text-xs text-ink-secondary leading-relaxed">
        <h2 className="font-display font-semibold text-sm text-ink">Known Limitations &amp; Accuracy</h2>
        <ul className="list-disc pl-4 space-y-1.5">
          <li>
            <strong>Token counts:</strong> When cached locally on the backend, <code>tiktoken (cl100k_base)</code>{' '}
            is exact for OpenAI BPE models and approximate for Anthropic/Gemini models. When offline or in the browser fallback engine, counts use a regex BPE heuristic and are labeled as estimates.
          </li>
          <li>
            <strong>KV-Cache auditing:</strong> Detects volatile prefix values (timestamps, UUIDs, session IDs, clock expressions). Actual cache hit behavior, minimum prefix length thresholds, and latency reductions depend on your LLM provider.
          </li>
          <li>
            <strong>Cost estimates:</strong> Dollar figures are hypothetical estimates calculated from token delta and selected per-million-token input rates, not billed invoice amounts.
          </li>
        </ul>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" size="sm" onClick={onOpenWorkbench}>
          Open Workbench
        </Button>
        <a
          href="https://github.com/MushtaqAhmadSaqi/PromptDiet"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-btn bg-surface border border-line hover:bg-elevated text-xs font-medium text-ink"
        >
          <GitHubIcon size={14} />
          <span>View Source on GitHub</span>
        </a>
      </div>
    </div>
  );
}
