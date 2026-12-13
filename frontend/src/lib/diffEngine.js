/**
 * Line-based LCS Diff Engine for PromptDiet.
 * Produces structured inline and side-by-side diffs with collapsible unchanged hunks
 * and a fast-path for very large payloads (>3,500 combined lines) to keep UI responsive.
 */

const MAX_LCS_CELLS = 900_000;

function computeLineOps(origLines, compLines) {
  const m = origLines.length;
  const n = compLines.length;

  if (m === 0 && n === 0) return [];
  if (m === 0) {
    return compLines.map((line, idx) => ({ type: 'add', origLine: null, compLine: idx + 1, text: line }));
  }
  if (n === 0) {
    return origLines.map((line, idx) => ({ type: 'del', origLine: idx + 1, compLine: null, text: line }));
  }

  // Fast-path for large inputs (e.g. 5,000-line logs): trim shared prefix/suffix and align by hash
  if (m * n > MAX_LCS_CELLS) {
    let prefix = 0;
    while (prefix < m && prefix < n && origLines[prefix] === compLines[prefix]) {
      prefix += 1;
    }
    let suffix = 0;
    while (
      suffix < m - prefix &&
      suffix < n - prefix &&
      origLines[m - 1 - suffix] === compLines[n - 1 - suffix]
    ) {
      suffix += 1;
    }

    const ops = [];
    for (let i = 0; i < prefix; i++) {
      ops.push({ type: 'eq', origLine: i + 1, compLine: i + 1, text: origLines[i] });
    }
    for (let i = prefix; i < m - suffix; i++) {
      ops.push({ type: 'del', origLine: i + 1, compLine: null, text: origLines[i] });
    }
    for (let j = prefix; j < n - suffix; j++) {
      ops.push({ type: 'add', origLine: null, compLine: j + 1, text: compLines[j] });
    }
    for (let s = 0; s < suffix; s++) {
      const oi = m - suffix + s;
      const ci = n - suffix + s;
      ops.push({ type: 'eq', origLine: oi + 1, compLine: ci + 1, text: origLines[oi] });
    }
    return ops;
  }

  // Standard DP LCS table
  const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    const row = dp[i];
    const nextRow = dp[i + 1];
    const oLine = origLines[i];
    for (let j = n - 1; j >= 0; j--) {
      if (oLine === compLines[j]) {
        row[j] = 1 + nextRow[j + 1];
      } else {
        row[j] = nextRow[j] >= row[j + 1] ? nextRow[j] : row[j + 1];
      }
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (origLines[i] === compLines[j]) {
      ops.push({ type: 'eq', origLine: i + 1, compLine: j + 1, text: origLines[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'del', origLine: i + 1, compLine: null, text: origLines[i] });
      i += 1;
    } else {
      ops.push({ type: 'add', origLine: null, compLine: j + 1, text: compLines[j] });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ type: 'del', origLine: i + 1, compLine: null, text: origLines[i] });
    i += 1;
  }
  while (j < n) {
    ops.push({ type: 'add', origLine: null, compLine: j + 1, text: compLines[j] });
    j += 1;
  }

  return ops;
}

export function buildDiffModel(original, compressed, { contextLines = 2 } = {}) {
  const origLines = original ? original.replace(/\r\n/g, '\n').split('\n') : [];
  const compLines = compressed ? compressed.replace(/\r\n/g, '\n').split('\n') : [];
  const ops = computeLineOps(origLines, compLines);

  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  for (const op of ops) {
    if (op.type === 'add') addedCount += 1;
    else if (op.type === 'del') removedCount += 1;
    else unchangedCount += 1;
  }

  // Group into display segments with collapsible unchanged runs
  const segments = [];
  const changeIndices = [];
  let i = 0;

  while (i < ops.length) {
    if (ops[i].type !== 'eq') {
      changeIndices.push(segments.length);
      while (i < ops.length && ops[i].type !== 'eq') {
        segments.push({ kind: 'line', op: ops[i], key: `l-${i}` });
        i += 1;
      }
      continue;
    }

    const eqStart = i;
    while (i < ops.length && ops[i].type === 'eq') {
      i += 1;
    }
    const eqLen = i - eqStart;
    const minCollapsible = contextLines * 2 + 2;

    if (eqLen > minCollapsible) {
      const topCtx = eqStart === 0 ? 0 : contextLines;
      const botCtx = i === ops.length ? 0 : contextLines;
      for (let k = 0; k < topCtx; k++) {
        segments.push({ kind: 'line', op: ops[eqStart + k], key: `l-${eqStart + k}` });
      }
      const hiddenStart = eqStart + topCtx;
      const hiddenEnd = i - botCtx;
      if (hiddenEnd > hiddenStart) {
        segments.push({
          kind: 'collapse',
          key: `c-${hiddenStart}`,
          hiddenOps: ops.slice(hiddenStart, hiddenEnd),
          count: hiddenEnd - hiddenStart,
        });
      }
      for (let k = hiddenEnd; k < i; k++) {
        segments.push({ kind: 'line', op: ops[k], key: `l-${k}` });
      }
    } else {
      for (let k = eqStart; k < i; k++) {
        segments.push({ kind: 'line', op: ops[k], key: `l-${k}` });
      }
    }
  }

  // Build paired rows for Side-by-Side view
  const sideBySideRows = [];
  let idx = 0;
  while (idx < ops.length) {
    const op = ops[idx];
    if (op.type === 'eq') {
      sideBySideRows.push({
        key: `s-${idx}`,
        left: { line: op.origLine, text: op.text, type: 'eq' },
        right: { line: op.compLine, text: op.text, type: 'eq' },
      });
      idx += 1;
      continue;
    }

    const dels = [];
    const adds = [];
    while (idx < ops.length && ops[idx].type !== 'eq') {
      if (ops[idx].type === 'del') dels.push(ops[idx]);
      else adds.push(ops[idx]);
      idx += 1;
    }

    const maxLen = Math.max(dels.length, adds.length);
    for (let k = 0; k < maxLen; k++) {
      const d = dels[k];
      const a = adds[k];
      sideBySideRows.push({
        key: `s-${idx}-${k}`,
        left: d ? { line: d.origLine, text: d.text, type: 'del' } : { line: null, text: '', type: 'empty' },
        right: a ? { line: a.compLine, text: a.text, type: 'add' } : { line: null, text: '', type: 'empty' },
      });
    }
  }

  return {
    ops,
    segments,
    sideBySideRows,
    changeIndices,
    stats: {
      addedCount,
      removedCount,
      unchangedCount,
      originalLines: origLines.length,
      compressedLines: compLines.length,
    },
  };
}
