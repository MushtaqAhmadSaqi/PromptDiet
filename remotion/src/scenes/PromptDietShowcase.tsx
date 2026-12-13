import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { THEME } from '../theme';

export interface PromptDietShowcaseProps {
  originalTokens: number;
  compressedTokens: number;
  reductionPct: number;
  tagline: string;
}

const STAGES = [
  { label: 'Stage 1', title: 'Log Deduplicator', stat: 'O(N) Context Keep' },
  { label: 'Stage 2', title: 'JSON & MCP Optimizer', stat: 'Safe / Balanced' },
  { label: 'Stage 3', title: 'Prompt Rewriter', stat: 'Gemini + Fallback' },
  { label: 'Stage 4', title: 'KV-Cache Auditor', stat: 'Prefix Audit' },
];

export const PromptDietShowcase: React.FC<PromptDietShowcaseProps> = ({
  originalTokens,
  compressedTokens,
  reductionPct,
  tagline,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const exitFrames = Math.round(fps * 0.35);
  const exitOpacity = interpolate(
    frame,
    [durationInFrames - exitFrames, durationInFrames],
    [1, 0],
    { easing: THEME.easings.outCubic, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const badgeSpring = spring({ frame, fps, config: THEME.springs.snappy });
  const titleSpring = spring({ frame: frame - 5, fps, config: THEME.springs.snappy });
  const subSpring = spring({ frame: frame - 12, fps, config: THEME.springs.smooth });

  const counterProgress = interpolate(frame, [Math.round(fps * 0.5), Math.round(fps * 1.9)], [0, 1], {
    easing: THEME.easings.outCubic,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const breatheY = Math.sin((frame / fps) * Math.PI * 1.2) * 4;
  const displayedPct = (reductionPct * counterProgress).toFixed(1);
  const displayedSaved = Math.round((originalTokens - compressedTokens) * counterProgress);

  return (
    <AbsoluteFill style={{ backgroundColor: THEME.colors.bg, fontFamily: THEME.fonts.display }}>
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(circle at 20% 25%, rgba(198,243,107,0.08), transparent 46%), radial-gradient(circle at 80% 75%, rgba(131,201,149,0.07), transparent 46%), #101210',
        }}
      />

      <AbsoluteFill
        style={{
          opacity: exitOpacity,
          justifyContent: 'center',
          alignItems: 'center',
          padding: 96,
          gap: 28,
        }}
      >
        <div
          style={{
            opacity: badgeSpring,
            transform: `translateY(${(1 - badgeSpring) * 24}px)`,
            padding: '10px 20px',
            borderRadius: 8,
            border: `1px solid ${THEME.colors.border}`,
            backgroundColor: THEME.colors.surface,
            color: THEME.colors.hero,
            fontSize: 20,
            fontFamily: THEME.fonts.mono,
            fontWeight: 600,
            letterSpacing: 2,
            textTransform: 'uppercase',
          }}
        >
          PromptDiet · Make every token count
        </div>

        <div
          style={{
            opacity: titleSpring,
            transform: `translateY(${(1 - titleSpring) * 36 + breatheY}px)`,
            fontSize: 108,
            fontWeight: 700,
            color: THEME.colors.text,
            letterSpacing: -3,
            lineHeight: 1.05,
            fontVariantNumeric: 'tabular-nums',
            textAlign: 'center',
          }}
        >
          -{displayedPct}% <span style={{ color: THEME.colors.hero }}>Context Overhead</span>
        </div>

        <div
          style={{
            opacity: subSpring,
            transform: `translateY(${(1 - subSpring) * 18}px)`,
            fontSize: 28,
            color: THEME.colors.secondary,
            textAlign: 'center',
            maxWidth: 1100,
          }}
        >
          {tagline} ·{' '}
          <strong style={{ color: THEME.colors.accent, fontFamily: THEME.fonts.mono }}>
            {displayedSaved.toLocaleString()} tokens reduced (illustrative fixture)
          </strong>
        </div>

        <div style={{ display: 'flex', gap: 22, marginTop: 24, width: '100%', maxWidth: 1440 }}>
          {STAGES.map((stage, idx) => {
            const cardSpring = spring({
              frame: frame - (Math.round(fps * 0.9) + idx * 5),
              fps,
              config: THEME.springs.snappy,
            });
            return (
              <div
                key={stage.label}
                style={{
                  flex: 1,
                  opacity: cardSpring,
                  transform: `translateY(${(1 - cardSpring) * 28}px)`,
                  backgroundColor: THEME.colors.surface,
                  border: `1px solid ${THEME.colors.border}`,
                  borderRadius: 12,
                  padding: '24px 26px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <span
                  style={{
                    fontSize: 17,
                    fontFamily: THEME.fonts.mono,
                    fontWeight: 600,
                    color: THEME.colors.hero,
                    textTransform: 'uppercase',
                  }}
                >
                  {stage.label}
                </span>
                <span style={{ fontSize: 26, fontWeight: 700, color: THEME.colors.text }}>
                  {stage.title}
                </span>
                <span
                  style={{
                    fontSize: 20,
                    fontFamily: THEME.fonts.mono,
                    color: THEME.colors.accent,
                    fontWeight: 500,
                  }}
                >
                  {stage.stat}
                </span>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
