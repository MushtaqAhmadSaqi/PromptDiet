const HISTORY_KEY = 'promptdiet_local_analytics_v1';
const MAX_LOCAL_RUNS = 200;

export function recordLocalRun(entry) {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];
    const next = [
      {
        id: entry.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        content_type: entry.content_type || 'prompt',
        strategy: entry.strategy || 'balanced',
        original_tokens: Number(entry.original_tokens) || 0,
        compressed_tokens: Number(entry.compressed_tokens) || 0,
        token_reduction_pct: Number(entry.token_reduction_pct) || 0,
        estimated_cost_saved: Number(entry.estimated_cost_saved) || 0,
        processing_time_ms: Number(entry.processing_time_ms) || 0,
        created_at: entry.created_at || new Date().toISOString(),
      },
      ...safeList,
    ].slice(0, MAX_LOCAL_RUNS);
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

export function getLocalAnalyticsSummary() {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const runs = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(runs) || runs.length === 0) {
      return {
        total_runs: 0,
        total_original_tokens: 0,
        total_compressed_tokens: 0,
        total_tokens_saved: 0,
        total_cost_saved_usd: 0,
        avg_reduction_pct: 0,
        avg_processing_time_ms: 0,
        most_used_mode: null,
        by_content_type: [],
        recent_runs: [],
      };
    }

    const totalRuns = runs.length;
    const totalOrig = runs.reduce((acc, r) => acc + (r.original_tokens || 0), 0);
    const totalComp = runs.reduce((acc, r) => acc + (r.compressed_tokens || 0), 0);
    const totalSaved = totalOrig - totalComp;
    const totalCost = runs.reduce((acc, r) => acc + (r.estimated_cost_saved || 0), 0);
    const avgRed = runs.reduce((acc, r) => acc + (r.token_reduction_pct || 0), 0) / totalRuns;
    const avgTime = runs.reduce((acc, r) => acc + (r.processing_time_ms || 0), 0) / totalRuns;

    const groups = new Map();
    for (const r of runs) {
      const key = r.content_type || 'prompt';
      if (!groups.has(key)) groups.set(key, { content_type: key, runs: 0, tokens_saved: 0, sumRed: 0 });
      const g = groups.get(key);
      g.runs += 1;
      g.tokens_saved += (r.original_tokens || 0) - (r.compressed_tokens || 0);
      g.sumRed += r.token_reduction_pct || 0;
    }

    const byContentType = Array.from(groups.values())
      .map((g) => ({
        content_type: g.content_type,
        runs: g.runs,
        tokens_saved: g.tokens_saved,
        avg_reduction_pct: Number((g.sumRed / g.runs).toFixed(2)),
      }))
      .sort((a, b) => b.runs - a.runs);

    return {
      total_runs: totalRuns,
      total_original_tokens: totalOrig,
      total_compressed_tokens: totalComp,
      total_tokens_saved: totalSaved,
      total_cost_saved_usd: Number(totalCost.toFixed(6)),
      avg_reduction_pct: Number(avgRed.toFixed(2)),
      avg_processing_time_ms: Number(avgTime.toFixed(2)),
      most_used_mode: byContentType[0]?.content_type || null,
      by_content_type: byContentType,
      recent_runs: runs.slice(0, 25).reverse(),
    };
  } catch {
    return {
      total_runs: 0,
      total_original_tokens: 0,
      total_compressed_tokens: 0,
      total_tokens_saved: 0,
      total_cost_saved_usd: 0,
      avg_reduction_pct: 0,
      avg_processing_time_ms: 0,
      most_used_mode: null,
      by_content_type: [],
      recent_runs: [],
    };
  }
}

export function clearLocalAnalytics() {
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore storage failures
  }
}
