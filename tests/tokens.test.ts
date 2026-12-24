import { describe, expect, it } from 'vitest';
import { DARK_FOREST_COLORS } from '@/theme/tokens';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function channelLuminance(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

function contrastRatio(foreground: string, background: string): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Dark Forest Editorial contrast tokens (WCAG 2.1)', () => {
  it('enforces Rule 1: dark ink on Lemon Lime #E8FF40 meets AAA', () => {
    expect(
      contrastRatio(DARK_FOREST_COLORS.text.onLime, DARK_FOREST_COLORS.accent.lime),
    ).toBeGreaterThanOrEqual(15);
    expect(
      contrastRatio(DARK_FOREST_COLORS.text.onLimeMuted, DARK_FOREST_COLORS.accent.lime),
    ).toBeGreaterThanOrEqual(11);
  });

  it('ensures primary and secondary text contrast on dark forest surfaces', () => {
    expect(
      contrastRatio(DARK_FOREST_COLORS.text.primary, DARK_FOREST_COLORS.bg.canvas),
    ).toBeGreaterThanOrEqual(15);
    expect(
      contrastRatio(DARK_FOREST_COLORS.text.primary, DARK_FOREST_COLORS.bg.surface),
    ).toBeGreaterThanOrEqual(11);
    expect(
      contrastRatio(DARK_FOREST_COLORS.text.secondary, DARK_FOREST_COLORS.bg.surface),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('ensures Sky Blue status and error tokens meet AA contrast', () => {
    expect(
      contrastRatio(DARK_FOREST_COLORS.accent.sky, DARK_FOREST_COLORS.bg.surface),
    ).toBeGreaterThanOrEqual(6.5);
    expect(
      contrastRatio(DARK_FOREST_COLORS.status.error, DARK_FOREST_COLORS.bg.surface),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(DARK_FOREST_COLORS.text.onSky, DARK_FOREST_COLORS.accent.sky),
    ).toBeGreaterThanOrEqual(9);
  });
});
