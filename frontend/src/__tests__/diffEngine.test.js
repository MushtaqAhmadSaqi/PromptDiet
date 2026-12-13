import { describe, expect, it } from 'vitest';
import { buildDiffModel } from '../lib/diffEngine';

describe('diffEngine', () => {
  it('computes additions, removals, and side-by-side rows', () => {
    const orig = 'line 1\nline 2\nline 3';
    const comp = 'line 1\nline 2 modified\nline 3\nline 4';
    const model = buildDiffModel(orig, comp);

    expect(model.stats.removedCount).toBe(1);
    expect(model.stats.addedCount).toBe(2);
    expect(model.stats.unchangedCount).toBe(2);
    expect(model.sideBySideRows.length).toBeGreaterThanOrEqual(4);
    expect(model.changeIndices.length).toBe(2);
  });

  it('collapses long unchanged runs into expandable segments', () => {
    const unchanged = Array.from({ length: 14 }, (_, i) => `same-${i}`);
    const orig = ['old', ...unchanged, 'end'].join('\n');
    const comp = ['new', ...unchanged, 'end'].join('\n');
    const model = buildDiffModel(orig, comp, { contextLines: 2 });

    const collapseSegs = model.segments.filter((s) => s.kind === 'collapse');
    expect(collapseSegs.length).toBe(1);
    expect(collapseSegs[0].count).toBeGreaterThan(5);
  });

  it('handles large inputs via prefix/suffix fast-path without blowing memory', () => {
    const orig = Array.from({ length: 2000 }, (_, i) => `line-${i}`).join('\n');
    const comp = ['line-0', 'changed', 'line-1999'].join('\n');
    const model = buildDiffModel(orig, comp);

    expect(model.stats.originalLines).toBe(2000);
    expect(model.stats.compressedLines).toBe(3);
  });
});
