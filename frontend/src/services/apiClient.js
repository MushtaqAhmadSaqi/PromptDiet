const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'unknown_error', isNetworkError = false, isTimeout = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.isNetworkError = isNetworkError;
    this.isTimeout = isTimeout;
  }
}

function combineSignals(externalSignal, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Request timed out', 'TimeoutError'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function getWorkspaceHeaders() {
  try {
    const ws = window.localStorage.getItem('promptdiet_workspace_id');
    if (ws && /^[A-Za-z0-9_-]{3,64}$/.test(ws)) {
      return { 'X-Workspace-Id': ws };
    }
  } catch {
    // ignore
  }
  return {};
}

async function request(path, { method = 'GET', body, signal, timeoutMs = 15000, retries = 0 } = {}) {
  let attempt = 0;
  while (attempt <= retries) {
    const { signal: combinedSignal, cleanup } = combineSignals(signal, timeoutMs);
    try {
      const headers = {
        ...getWorkspaceHeaders(),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      };
      const resp = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        signal: combinedSignal,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      if (!resp.ok) {
        let parsedDetail = `${resp.status} ${resp.statusText}`;
        let errorCode = `http_${resp.status}`;
        try {
          const errJson = await resp.json();
          if (errJson?.detail) parsedDetail = typeof errJson.detail === 'string' ? errJson.detail : JSON.stringify(errJson.detail);
          if (errJson?.error_code) errorCode = errJson.error_code;
        } catch {
          try {
            const text = await resp.text();
            if (text) parsedDetail = text;
          } catch {
            // keep default status text
          }
        }
        throw new ApiError(parsedDetail, { status: resp.status, code: errorCode });
      }

      return await resp.json();
    } catch (err) {
      if (signal?.aborted) {
        throw err;
      }
      const isTimeout = err?.name === 'TimeoutError' || err?.message === 'Request timed out';
      const isNetwork = !(err instanceof ApiError) && (err instanceof TypeError || isTimeout);

      if ((isNetwork || (err instanceof ApiError && err.status >= 500)) && attempt < retries) {
        attempt += 1;
        await new Promise((r) => setTimeout(r, 250 * attempt));
        continue;
      }

      if (err instanceof ApiError) throw err;
      throw new ApiError(isTimeout ? 'Backend request timed out.' : 'Backend service is unreachable.', {
        status: 0,
        code: isTimeout ? 'timeout' : 'network_unreachable',
        isNetworkError: true,
        isTimeout,
      });
    } finally {
      cleanup();
    }
  }
}

export function fetchHealth(signal) {
  return request('/api/health', { signal, timeoutMs: 5000, retries: 1 });
}

export function compressPayload({
  content,
  contentType = 'auto',
  strategy = 'balanced',
  stages,
  options = {},
  pricingModel = 'gpt-4o',
  customPricePerMillion = null,
  recordTelemetry = true,
  signal,
}) {
  return request('/api/compress', {
    method: 'POST',
    signal,
    timeoutMs: 15000,
    body: {
      content,
      content_type: contentType,
      strategy,
      stages: {
        log_dedup: stages?.log_dedup ?? true,
        json_crush: stages?.json_crush ?? true,
        cache_audit: stages?.cache_audit ?? true,
      },
      options,
      pricing_model: pricingModel,
      custom_price_per_million: customPricePerMillion,
      record_telemetry: recordTelemetry,
    },
  });
}

export function rewritePayload({
  content,
  style = 'pipe_delimited',
  maxOutputTokens = 300,
  pricingModel = 'gpt-4o',
  customPricePerMillion = null,
  recordTelemetry = true,
  signal,
}) {
  return request('/api/rewrite', {
    method: 'POST',
    signal,
    timeoutMs: 30000,
    body: {
      content,
      style,
      max_output_tokens: maxOutputTokens,
      pricing_model: pricingModel,
      custom_price_per_million: customPricePerMillion,
      record_telemetry: recordTelemetry,
    },
  });
}

export function previewCacheRelocation({ content, prefixRatio = 0.2, signal }) {
  return request('/api/cache-audit/preview-relocation', {
    method: 'POST',
    signal,
    timeoutMs: 8000,
    body: { content, prefix_ratio: prefixRatio },
  });
}

export function fetchFixtures(signal) {
  return request('/api/fixtures', { signal, timeoutMs: 8000, retries: 1 });
}

export function fetchStats(signal) {
  return request('/api/stats', { signal, timeoutMs: 8000, retries: 1 });
}

export function clearBackendStats() {
  return request('/api/stats', { method: 'DELETE', timeoutMs: 8000 });
}

export function fetchTemplates(params = {}, signal) {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.contentType && params.contentType !== 'all') qs.set('content_type', params.contentType);
  if (params.tag) qs.set('tag', params.tag);
  const query = qs.toString();
  return request(`/api/templates${query ? `?${query}` : ''}`, { signal, timeoutMs: 8000, retries: 1 });
}

export function createTemplate(template) {
  return request('/api/templates', { method: 'POST', body: template, timeoutMs: 8000 });
}

export function updateTemplate(id, patch) {
  return request(`/api/templates/${encodeURIComponent(id)}`, { method: 'PUT', body: patch, timeoutMs: 8000 });
}

export function deleteTemplate(id) {
  return request(`/api/templates/${encodeURIComponent(id)}`, { method: 'DELETE', timeoutMs: 8000 });
}
