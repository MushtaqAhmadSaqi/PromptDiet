const INT_FORMATTER = new Intl.NumberFormat();

export function formatTokens(num) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return '0';
  return INT_FORMATTER.format(Math.round(Number(num)));
}

export function formatSignedTokens(num) {
  const n = Math.round(Number(num) || 0);
  if (n > 0) return `-${INT_FORMATTER.format(n)}`;
  if (n < 0) return `+${INT_FORMATTER.format(Math.abs(n))}`;
  return '0';
}

export function formatPercent(num) {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return '0.0%';
  return `${Number(num).toFixed(1)}%`;
}

export function formatCost(usd) {
  const val = Number(usd) || 0;
  if (val === 0) return '$0.00';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs < 0.0001) return `${sign}$${abs.toFixed(6)}`;
  if (abs < 0.01) return `${sign}$${abs.toFixed(4)}`;
  return `${sign}$${abs.toFixed(3)}`;
}

export function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
  return `${(b / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatMs(ms) {
  if (ms === null || ms === undefined || Number.isNaN(Number(ms))) return '0.0 ms';
  return `${Number(ms).toFixed(1)} ms`;
}

export function countWords(text) {
  if (!text || !text.trim()) return 0;
  return text.trim().split(/\s+/).length;
}
