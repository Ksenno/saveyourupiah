import React from 'react';
import { Text, type TextProps } from 'react-native';
import { DARK_FOREST_COLORS, FONT_FAMILIES } from '@/theme/tokens';

export type CurrencyTextSize = 'hero' | 'title' | 'row' | 'meta';
export type CurrencyTextTone = 'onLime' | 'light' | 'muted' | 'lime';

interface CurrencyTextProps extends Omit<TextProps, 'children'> {
  amount: bigint | number | string;
  size?: CurrencyTextSize;
  tone?: CurrencyTextTone;
  negative?: boolean;
}

// Chamfered geometric numeric typeface (Chakra Petch) aligned with Neue Machina display headers.
const NUMERIC_FAMILY = {
  hero: FONT_FAMILIES.numericSemiBold,
  title: FONT_FAMILIES.numericSemiBold,
  row: FONT_FAMILIES.numericMedium,
  meta: FONT_FAMILIES.numericMedium,
} as const;

const SIZE_STYLES: Record<
  CurrencyTextSize,
  { symbol: number; number: number; lineHeight: number; tracking: number; family: string }
> = {
  hero: {
    symbol: 21,
    number: 34,
    lineHeight: 40,
    tracking: -0.68,
    family: NUMERIC_FAMILY.hero,
  },
  title: {
    symbol: 16,
    number: 24,
    lineHeight: 30,
    tracking: -0.48,
    family: NUMERIC_FAMILY.title,
  },
  row: {
    symbol: 11,
    number: 15,
    lineHeight: 20,
    tracking: -0.15,
    family: NUMERIC_FAMILY.row,
  },
  meta: {
    symbol: 10,
    number: 12,
    lineHeight: 16,
    tracking: 0,
    family: NUMERIC_FAMILY.meta,
  },
};

const TONE_COLORS: Record<CurrencyTextTone, { symbol: string; number: string }> = {
  onLime: {
    symbol: DARK_FOREST_COLORS.text.onLimeMuted,
    number: DARK_FOREST_COLORS.text.onLime,
  },
  light: {
    symbol: DARK_FOREST_COLORS.text.secondary,
    number: DARK_FOREST_COLORS.text.primary,
  },
  muted: {
    symbol: DARK_FOREST_COLORS.text.secondary,
    number: DARK_FOREST_COLORS.text.secondary,
  },
  lime: {
    symbol: DARK_FOREST_COLORS.accent.lime,
    number: DARK_FOREST_COLORS.accent.lime,
  },
};

function formatIntegerDigits(value: bigint | number | string): { digits: string; isNeg: boolean } {
  let raw: bigint;
  if (typeof value === 'bigint') {
    raw = value;
  } else if (typeof value === 'number') {
    raw = BigInt(Math.round(value));
  } else {
    const cleaned = value.trim();
    raw = /^-?\d+$/.test(cleaned) ? BigInt(cleaned) : 0n;
  }
  const isNeg = raw < 0n;
  const absStr = (isNeg ? -raw : raw).toString();
  const formatted = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return { digits: formatted, isNeg };
}

export function CurrencyText({
  amount,
  size = 'row',
  tone = 'light',
  negative = false,
  style,
  ...props
}: CurrencyTextProps) {
  const spec = SIZE_STYLES[size];
  const palette = TONE_COLORS[tone];
  const { digits, isNeg } = formatIntegerDigits(amount);
  const showMinus = negative || isNeg;

  return (
    <Text
      style={[
        {
          fontFamily: spec.family,
          fontSize: spec.number,
          lineHeight: spec.lineHeight,
          letterSpacing: spec.tracking,
          color: palette.number,
          fontVariant: ['tabular-nums'],
        },
        style,
      ]}
      {...props}
    >
      <Text
        style={{
          fontFamily: FONT_FAMILIES.sans,
          fontSize: spec.symbol,
          color: palette.symbol,
          letterSpacing: 0,
        }}
      >
        {showMinus ? '-Rp ' : 'Rp '}
      </Text>
      {digits}
    </Text>
  );
}
