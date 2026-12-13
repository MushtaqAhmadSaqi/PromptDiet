import React, { useState } from 'react';
import ThemeSwitcher from '../../components/ui/ThemeSwitcher';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { MODEL_PRICING } from '../../lib/pricing';
import { clearLocalAnalytics } from '../../lib/localAnalytics';

export default function SettingsView({
  themePreference,
  onThemeChange,
  defaultStrategy,
  onChangeDefaultStrategy,
  pricingModel,
  onChangePricingModel,
  customPricePerMillion,
  onChangeCustomPrice,
  autoCompress,
  onToggleAutoCompress,
  telemetryEnabled,
  onToggleTelemetry,
  onNotify,
}) {
  const [confirmReset, setConfirmReset] = useState(false);

  const handleResetAllLocalData = () => {
    clearLocalAnalytics();
    try {
      window.localStorage.removeItem('promptdiet_templates');
    } catch {
      // ignore
    }
    onNotify?.({
      title: 'Local Data Cleared',
      message: 'Cleared browser-local templates and analytics history.',
      type: 'info',
    });
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display font-semibold text-xl text-ink">Settings</h1>
        <p className="text-xs text-ink-secondary mt-0.5">
          Preferences are stored locally in your browser.
        </p>
      </div>

      <section className="bg-surface border border-line rounded-card divide-y divide-line text-xs">
        <div className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-medium text-ink">Appearance</div>
            <div className="text-ink-muted mt-0.5">
              Choose dark, light, or match your operating system preference.
            </div>
          </div>
          <ThemeSwitcher preference={themePreference} onChange={onThemeChange} />
        </div>

        <div className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-medium text-ink">Default Compression Strategy</div>
            <div className="text-ink-muted mt-0.5">
              JSON &amp; MCP mode always starts in Safe mode unless switched manually.
            </div>
          </div>
          <select
            aria-label="Default compression strategy"
            value={defaultStrategy}
            onChange={(e) => onChangeDefaultStrategy(e.target.value)}
            className="bg-canvas-alt border border-line rounded-btn px-3 py-1.5 text-ink"
          >
            <option value="safe">Safe (Lossless)</option>
            <option value="balanced">Balanced</option>
            <option value="aggressive">Aggressive (Lossy)</option>
          </select>
        </div>

        <div className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-medium text-ink">Default Pricing Model</div>
            <div className="text-ink-muted mt-0.5">
              Used for hypothetical input-token cost estimates.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Default pricing model"
              value={pricingModel}
              onChange={(e) => onChangePricingModel(e.target.value)}
              className="bg-canvas-alt border border-line rounded-btn px-3 py-1.5 text-ink"
            >
              {Object.entries(MODEL_PRICING).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name} (${v.costPerMillion}/1M)
                </option>
              ))}
              <option value="custom">Custom rate</option>
            </select>
            {pricingModel === 'custom' && (
              <input
                type="number"
                min="0"
                step="0.01"
                value={customPricePerMillion ?? ''}
                onChange={(e) =>
                  onChangeCustomPrice(e.target.value === '' ? null : Number(e.target.value))
                }
                placeholder="2.50"
                className="w-20 bg-canvas-alt border border-line rounded-btn px-2 py-1.5 font-mono text-ink"
              />
            )}
          </div>
        </div>

        <div className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="font-medium text-ink">Auto-Optimize on Typing (260ms Debounce)</div>
            <div className="text-ink-muted mt-0.5">
              Automatically runs deterministic compression (never calls Gemini automatically).
            </div>
          </div>
          <input
            type="checkbox"
            aria-label="Enable auto-optimize on typing"
            checked={autoCompress}
            onChange={(e) => onToggleAutoCompress(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
          />
        </div>

        <div className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="font-medium text-ink">Record Compression Telemetry</div>
            <div className="text-ink-muted mt-0.5">
              Save token counts and processing durations for the Analytics dashboard.
            </div>
          </div>
          <input
            type="checkbox"
            aria-label="Enable compression telemetry"
            checked={telemetryEnabled}
            onChange={(e) => onToggleTelemetry(e.target.checked)}
            className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
          />
        </div>

        <div className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-medium text-ink">Reset Browser Storage</div>
            <div className="text-ink-muted mt-0.5">
              Remove saved browser-local templates and local analytics history.
            </div>
          </div>
          <Button variant="danger" size="sm" onClick={() => setConfirmReset(true)}>
            Clear Browser Data
          </Button>
        </div>
      </section>

      <ConfirmDialog
        isOpen={confirmReset}
        title="Clear Browser Data"
        message="This removes all browser-local templates and local analytics runs. Backend database records are unaffected."
        confirmLabel="Clear Local Data"
        onConfirm={handleResetAllLocalData}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
