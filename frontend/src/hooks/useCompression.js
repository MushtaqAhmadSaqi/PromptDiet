import { useState, useEffect, useCallback, useRef } from 'react';
import { useDebounce } from './useDebounce';
import { ApiError, compressPayload } from '../services/apiClient';
import { compressLocal } from '../lib/localEngine';
import { recordLocalRun } from '../lib/localAnalytics';

const MODE_STAGE_DEFAULTS = {
  prompt: { log_dedup: false, json_crush: false, cache_audit: true },
  log: { log_dedup: true, json_crush: false, cache_audit: false },
  json: { log_dedup: false, json_crush: true, cache_audit: false },
  cache: { log_dedup: false, json_crush: false, cache_audit: true },
};

const MODE_CONTENT_TYPE = {
  prompt: 'prompt',
  log: 'log',
  json: 'json',
  cache: 'prompt',
};

export function useCompression({
  content,
  initialMode = 'prompt',
  defaultStrategy = 'balanced',
  pricingModel = 'gpt-4o',
  customPricePerMillion = null,
  autoCompress = true,
  telemetryEnabled = true,
}) {
  const [mode, setModeState] = useState(initialMode);
  const [strategy, setStrategy] = useState(
    initialMode === 'json' ? 'safe' : defaultStrategy
  );
  const [stages, setStages] = useState(MODE_STAGE_DEFAULTS[initialMode] || MODE_STAGE_DEFAULTS.prompt);
  const [options, setOptions] = useState({
    log_context_lines: 3,
    preserve_error_context: true,
    strip_boilerplate_keys: true,
    dedup_arrays: false,
    strip_descriptions: false,
    cache_prefix_ratio: 0.2,
  });

  const [compressedData, setCompressedData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [engineMode, setEngineMode] = useState('fastapi');

  const abortControllerRef = useRef(null);
  const requestSeqRef = useRef(0);
  const debouncedContent = useDebounce(content, 260);

  const setMode = useCallback((nextMode) => {
    setModeState(nextMode);
    setStages(MODE_STAGE_DEFAULTS[nextMode] || MODE_STAGE_DEFAULTS.prompt);
    if (nextMode === 'json') {
      setStrategy((prev) => (prev === 'balanced' ? 'safe' : prev));
    }
  }, []);

  const executeCompression = useCallback(
    async (textToCompress, { recordRun = true } = {}) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const seq = ++requestSeqRef.current;

      if (!textToCompress || !textToCompress.trim()) {
        setCompressedData(null);
        setError(null);
        setIsLoading(false);
        return null;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsLoading(true);
      setError(null);

      const contentType = MODE_CONTENT_TYPE[mode] || 'prompt';

      try {
        const response = await compressPayload({
          content: textToCompress,
          contentType,
          strategy,
          stages,
          options,
          pricingModel,
          customPricePerMillion,
          recordTelemetry: telemetryEnabled && recordRun,
          signal: controller.signal,
        });

        if (seq !== requestSeqRef.current || controller.signal.aborted) {
          return null;
        }

        setCompressedData(response);
        setEngineMode('fastapi');
        if (telemetryEnabled && recordRun && response?.metrics) {
          recordLocalRun({
            content_type: response.resolved_content_type || contentType,
            strategy,
            original_tokens: response.metrics.original_tokens,
            compressed_tokens: response.metrics.compressed_tokens,
            token_reduction_pct: response.metrics.token_reduction_pct,
            estimated_cost_saved: response.metrics.estimated_cost_saved_usd,
            processing_time_ms: response.metrics.processing_time_ms,
          });
        }
        return response;
      } catch (err) {
        if (seq !== requestSeqRef.current || err?.name === 'AbortError' || controller.signal.aborted) {
          return null;
        }

        // Surface explicit client/limit errors (400, 413, 422, 429) rather than hiding them
        if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
          setError({
            status: err.status,
            code: err.code,
            message: err.message,
          });
          setIsLoading(false);
          return null;
        }

        // Network/backend unavailability -> deterministic browser engine fallback
        const localResult = compressLocal({
          content: textToCompress,
          contentType,
          strategy,
          stages,
          options,
          pricingModel,
          customPricePerMillion,
        });
        setCompressedData(localResult);
        setEngineMode('local');
        setError(null);
        if (telemetryEnabled && recordRun && localResult?.metrics) {
          recordLocalRun({
            content_type: localResult.resolved_content_type || contentType,
            strategy,
            original_tokens: localResult.metrics.original_tokens,
            compressed_tokens: localResult.metrics.compressed_tokens,
            token_reduction_pct: localResult.metrics.token_reduction_pct,
            estimated_cost_saved: localResult.metrics.estimated_cost_saved_usd,
            processing_time_ms: localResult.metrics.processing_time_ms,
          });
        }
        return localResult;
      } finally {
        if (seq === requestSeqRef.current && !controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [mode, strategy, stages, options, pricingModel, customPricePerMillion, telemetryEnabled]
  );

  useEffect(() => {
    if (!autoCompress) return undefined;
    executeCompression(debouncedContent, { recordRun: true });
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [debouncedContent, autoCompress, executeCompression]);

  const runOptimizeNow = useCallback(
    () => executeCompression(content, { recordRun: true }),
    [content, executeCompression]
  );

  return {
    mode,
    setMode,
    strategy,
    setStrategy,
    stages,
    setStages,
    options,
    setOptions,
    compressedData,
    setCompressedData,
    isLoading,
    error,
    setError,
    engineMode,
    runOptimizeNow,
  };
}
