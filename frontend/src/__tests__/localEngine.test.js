import { describe, expect, it } from 'vitest';
import {
  compressLocal,
  previewCacheRelocationLocal,
  rewriteLocal,
} from '../lib/localEngine';
import { formatCost, formatSignedTokens } from '../lib/formatters';

describe('localEngine', () => {
  it('keeps Safe JSON mode 100% lossless and executable', () => {
    const input = JSON.stringify({
      $schema: 'http://json-schema.org/draft-07/schema#',
      tools: [
        { name: 'ping', description: 'Ping', parameters: { type: 'object', properties: { a: { type: 'string', description: 'A' } } } },
        { name: 'ping', description: 'Ping', parameters: { type: 'object', properties: { a: { type: 'string', description: 'A' } } } },
      ],
    }, null, 2);

    const safe = compressLocal({ content: input, contentType: 'json', strategy: 'safe' });
    expect(safe.is_lossy).toBe(false);
    expect(safe.is_executable_schema).toBe(true);
    const parsedSafe = JSON.parse(safe.compressed);
    expect(parsedSafe.$schema).toBe('http://json-schema.org/draft-07/schema#');
    expect(parsedSafe.tools).toHaveLength(2);

    const aggressive = compressLocal({ content: input, contentType: 'json', strategy: 'aggressive' });
    expect(aggressive.is_lossy).toBe(true);
    expect(aggressive.is_executable_schema).toBe(false);
    const parsedAgg = JSON.parse(aggressive.compressed);
    expect(parsedAgg.tools).toHaveLength(1);
    expect(parsedAgg.tools[0].__repeated).toBe(2);
  });

  it('preserves stack traces and context lines in log deduplication', () => {
    const lines = [
      ...Array.from({ length: 10 }, (_, i) => `2026-12-13T10:00:0${i}Z INFO Worker tick`),
      '2026-12-13T10:00:10Z ERROR Uncaught TypeError',
      '    at parse (index.js:12:4)',
      '    at parse (index.js:12:4)',
    ].join('\n');

    const res = compressLocal({ content: lines, contentType: 'log', strategy: 'balanced' });
    expect(res.compressed).toContain('ERROR Uncaught TypeError');
    expect(res.compressed).toContain('10:00:08Z INFO Worker tick');
    expect(res.compressed).toContain('[previous line repeated');
    expect(res.compressed.match(/at parse/g)).toHaveLength(2);
  });

  it('does not clamp negative token savings to zero', () => {
    const res = rewriteLocal({ content: 'No filler', style: 'bullet' });
    // "- No filler" adds "- " token overhead
    expect(res.metrics.tokens_saved).toBeLessThanOrEqual(0);
    expect(formatSignedTokens(-3)).toBe('+3');
    expect(formatCost(-0.0005)).toBe('-$0.0005');
  });

  it('generates non-destructive KV-cache suffix relocation preview', () => {
    const prompt = 'Session: 123e4567-e89b-12d3-a456-426614174000\nAlways answer in JSON.';
    const preview = previewCacheRelocationLocal(prompt);
    expect(preview.relocated_line_count).toBe(1);
    expect(preview.relocated.indexOf('Always answer in JSON.')).toBeLessThan(
      preview.relocated.indexOf('123e4567-e89b-12d3-a456-426614174000')
    );
  });
});
