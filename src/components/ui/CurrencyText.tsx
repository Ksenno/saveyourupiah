import React, { useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { DARK_FOREST_COLORS, FONT_FAMILIES } from '@/theme/tokens';

export type CurrencyTextSize = 'hero' | 'title' | 'row' | 'meta';
export type CurrencyTextTone = 'onLime' | 'light' | 'muted' | 'lime';

export interface CurrencyTextProps extends Omit<TextProps, 'children'> {
  amount: bigint | number | string;
  size?: CurrencyTextSize;
  tone?: CurrencyTextTone;
  negative?: boolean;
  animated?: boolean;
}

export interface CurrencyDigitSlot {
  key: string;
  char: string;
  digit: number | null;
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

const ODOMETER_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

const ODOMETER_SPRING = {
  damping: 22,
  stiffness: 190,
  mass: 0.85,
} as const;

export function formatCurrencyIntegerDigits(value: bigint | number | string): {
  digits: string;
  isNeg: boolean;
} {
  let raw: bigint;
  if (typeof value === 'bigint') {
    raw = value;
  } else if (typeof value === 'number') {
    raw = Number.isFinite(value) ? BigInt(Math.round(value)) : 0n;
  } else {
    const cleaned = value.trim();
    raw = /^-?\d+$/.test(cleaned) ? BigInt(cleaned) : 0n;
  }
  const isNeg = raw < 0n;
  const absStr = (isNeg ? -raw : raw).toString();
  const formatted = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return { digits: formatted, isNeg };
}

/**
 * Splits a formatted digit string (e.g. "284.500") into place-value keyed slots
 * counted from the right so existing place values stay mounted and roll smoothly
 * when the total gains or loses digits.
 */
export function buildOdometerSlots(formattedDigits: string): CurrencyDigitSlot[] {
  const len = formattedDigits.length;
  return Array.from(formattedDigits, (char, index) => {
    const rightIndex = len - 1 - index;
    const isDigit = char >= '0' && char <= '9';
    return {
      key: `${isDigit ? 'digit' : 'sep'}-${rightIndex}`,
      char,
      digit: isDigit ? Number(char) : null,
    };
  });
}

function extractAnimatedContainerStyle(style: StyleProp<TextStyle>): {
  containerStyle: ViewStyle | undefined;
  colorOverride: string | undefined;
} {
  if (!style) {
    return { containerStyle: undefined, colorOverride: undefined };
  }
  const flat = StyleSheet.flatten(style);
  if (!flat) {
    return { containerStyle: undefined, colorOverride: undefined };
  }
  const container: ViewStyle = {
    ...(flat.margin !== undefined ? { margin: flat.margin } : {}),
    ...(flat.marginTop !== undefined ? { marginTop: flat.marginTop } : {}),
    ...(flat.marginBottom !== undefined ? { marginBottom: flat.marginBottom } : {}),
    ...(flat.marginLeft !== undefined ? { marginLeft: flat.marginLeft } : {}),
    ...(flat.marginRight !== undefined ? { marginRight: flat.marginRight } : {}),
    ...(flat.marginHorizontal !== undefined ? { marginHorizontal: flat.marginHorizontal } : {}),
    ...(flat.marginVertical !== undefined ? { marginVertical: flat.marginVertical } : {}),
    ...(flat.alignSelf !== undefined ? { alignSelf: flat.alignSelf } : {}),
    ...(flat.flex !== undefined ? { flex: flat.flex } : {}),
    ...(flat.flexShrink !== undefined ? { flexShrink: flat.flexShrink } : {}),
    ...(flat.opacity !== undefined ? { opacity: flat.opacity } : {}),
  };

  return {
    containerStyle: Object.keys(container).length > 0 ? container : undefined,
    colorOverride: typeof flat.color === 'string' ? flat.color : undefined,
  };
}

interface DigitWheelColumnProps {
  digit: number;
  lineHeight: number;
  fontSize: number;
  fontFamily: string;
  letterSpacing: number;
  color: string;
}

function DigitWheelColumn({
  digit,
  lineHeight,
  fontSize,
  fontFamily,
  letterSpacing,
  color,
}: DigitWheelColumnProps) {
  const translateY = useSharedValue(0);

  useEffect(() => {
    translateY.set(withSpring(-digit * lineHeight, ODOMETER_SPRING));
  }, [digit, lineHeight, translateY]);

  const wheelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <View style={{ height: lineHeight, overflow: 'hidden' }}>
      <Animated.View style={wheelStyle}>
        {ODOMETER_DIGITS.map((glyph) => (
          <Text
            key={glyph}
            allowFontScaling={false}
            style={{
              height: lineHeight,
              fontFamily,
              fontSize,
              lineHeight,
              letterSpacing,
              color,
              fontVariant: ['tabular-nums'],
              textAlign: 'center',
              includeFontPadding: false,
            }}
          >
            {glyph}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

export function CurrencyText({
  amount,
  size = 'row',
  tone = 'light',
  negative = false,
  animated = false,
  style,
  accessibilityLabel,
  testID,
  ...props
}: CurrencyTextProps) {
  const reducedMotion = useReducedMotion();
  const spec = SIZE_STYLES[size];
  const palette = TONE_COLORS[tone];
  const { digits, isNeg } = formatCurrencyIntegerDigits(amount);
  const showMinus = negative || isNeg;
  const prefix = showMinus ? '-Rp ' : 'Rp ';
  const fullFormattedText = `${prefix}${digits}`;

  if (animated && !reducedMotion) {
    const slots = buildOdometerSlots(digits);
    const { containerStyle, colorOverride } = extractAnimatedContainerStyle(style);
    const numberColor = colorOverride ?? palette.number;
    const prefixBottomOffset = Math.max(1, Math.round((spec.lineHeight - spec.number) * 0.65));

    return (
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={accessibilityLabel ?? fullFormattedText}
        testID={testID}
        style={[
          {
            flexDirection: 'row',
            alignItems: 'flex-end',
            height: spec.lineHeight,
          },
          containerStyle,
        ]}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            height: spec.lineHeight,
          }}
        >
          <Text
            allowFontScaling={false}
            style={{
              fontFamily: FONT_FAMILIES.sans,
              fontSize: spec.symbol,
              lineHeight: spec.symbol + 3,
              paddingBottom: prefixBottomOffset,
              color: palette.symbol,
              letterSpacing: 0,
              includeFontPadding: false,
            }}
          >
            {prefix}
          </Text>
          {slots.map((slot) =>
            slot.digit !== null ? (
              <DigitWheelColumn
                key={slot.key}
                digit={slot.digit}
                lineHeight={spec.lineHeight}
                fontSize={spec.number}
                fontFamily={spec.family}
                letterSpacing={spec.tracking}
                color={numberColor}
              />
            ) : (
              <Text
                key={slot.key}
                allowFontScaling={false}
                style={{
                  height: spec.lineHeight,
                  fontFamily: spec.family,
                  fontSize: spec.number,
                  lineHeight: spec.lineHeight,
                  letterSpacing: spec.tracking,
                  color: numberColor,
                  fontVariant: ['tabular-nums'],
                  includeFontPadding: false,
                }}
              >
                {slot.char}
              </Text>
            ),
          )}
        </View>
      </View>
    );
  }

  return (
    <Text
      accessibilityLabel={accessibilityLabel}
      testID={testID}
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
        {prefix}
      </Text>
      {digits}
    </Text>
  );
}
