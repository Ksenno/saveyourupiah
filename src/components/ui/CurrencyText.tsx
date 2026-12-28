import React, { useEffect, useRef, useState } from 'react';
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
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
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
  fullSpinOnMount?: boolean;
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
const ODOMETER_DIGITS_DOUBLE = [...ODOMETER_DIGITS, ...ODOMETER_DIGITS] as const;

// Near-critically damped mechanical watch glide (zero jitter).
const ODOMETER_SPRING = {
  damping: 24,
  stiffness: 140,
  mass: 1,
} as const;

const FULL_SPIN_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const FULL_SPIN_DURATION_MS = 1150;
const HERO_WHEEL_SETTLE_MS = 1550;
const COUNT_UP_DURATION_MS = 520;

function toBigIntAmount(value: bigint | number | string): bigint {
  if (typeof value === 'bigint') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? BigInt(Math.round(value)) : 0n;
  }
  const cleaned = value.trim();
  return /^-?\d+$/.test(cleaned) ? BigInt(cleaned) : 0n;
}

export function formatCurrencyIntegerDigits(value: bigint | number | string): {
  digits: string;
  isNeg: boolean;
} {
  const raw = toBigIntAmount(value);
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
  mountDelayMs: number;
  fullSpinOnMount: boolean;
}

function DigitWheelColumn({
  digit,
  lineHeight,
  fontSize,
  fontFamily,
  letterSpacing,
  color,
  mountDelayMs,
  fullSpinOnMount,
}: DigitWheelColumnProps) {
  const translateY = useSharedValue(0);
  const hasAnimatedMountRef = useRef(false);
  const glyphs = fullSpinOnMount ? ODOMETER_DIGITS_DOUBLE : ODOMETER_DIGITS;

  useEffect(() => {
    const targetIndex = fullSpinOnMount ? 10 + digit : digit;
    const targetY = -targetIndex * lineHeight;

    if (!hasAnimatedMountRef.current) {
      hasAnimatedMountRef.current = true;
      if (fullSpinOnMount) {
        const spinAnim = withTiming(targetY, {
          duration: FULL_SPIN_DURATION_MS,
          easing: FULL_SPIN_EASING,
        });
        translateY.set(mountDelayMs > 0 ? withDelay(mountDelayMs, spinAnim) : spinAnim);
        return;
      }
      if (mountDelayMs > 0) {
        translateY.set(withDelay(mountDelayMs, withSpring(targetY, ODOMETER_SPRING)));
        return;
      }
    }

    translateY.set(withSpring(targetY, ODOMETER_SPRING));
  }, [digit, lineHeight, mountDelayMs, fullSpinOnMount, translateY]);

  const wheelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <View style={{ height: lineHeight, overflow: 'hidden' }}>
      <Animated.View style={wheelStyle}>
        {glyphs.map((glyph, glyphIdx) => (
          <Text
            key={`${glyphIdx}-${glyph}`}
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

/**
 * Single-Text count-up hook for non-hero rows (title, row, meta).
 * Renders 1 native Text node instead of 20 Text nodes per digit.
 */
function useCountUpAmount(
  target: bigint,
  enabled: boolean,
  startFromZeroOnMount: boolean,
): bigint {
  const [displayed, setDisplayed] = useState<bigint>(() =>
    enabled && startFromZeroOnMount && target !== 0n ? 0n : target,
  );
  const currentRef = useRef<bigint>(displayed);

  useEffect(() => {
    currentRef.current = displayed;
  }, [displayed]);

  useEffect(() => {
    if (!enabled) {
      if (currentRef.current !== target) {
        currentRef.current = target;
        setDisplayed(target);
      }
      return;
    }

    const from = currentRef.current;
    if (from === target) {
      return;
    }

    const delta = target - from;
    const startTime = Date.now();
    let frameId: number | null = null;
    let cancelled = false;

    const tick = () => {
      if (cancelled) {
        return;
      }
      const elapsed = Date.now() - startTime;
      const progress = Math.min(1, elapsed / COUNT_UP_DURATION_MS);
      const eased = 1 - Math.pow(1 - progress, 3);
      const scaledEased = BigInt(Math.round(eased * 1000));
      const next = progress >= 1 ? target : from + (delta * scaledEased) / 1000n;

      if (next !== currentRef.current) {
        currentRef.current = next;
        setDisplayed(next);
      }

      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }
    };
  }, [target, enabled]);

  return enabled ? displayed : target;
}

export const CurrencyText = React.memo(function CurrencyText({
  amount,
  size = 'row',
  tone = 'light',
  negative = false,
  animated = false,
  fullSpinOnMount = false,
  style,
  accessibilityLabel,
  testID,
  ...props
}: CurrencyTextProps) {
  const reducedMotion = useReducedMotion();
  const spec = SIZE_STYLES[size];
  const palette = TONE_COLORS[tone];
  const targetBigInt = toBigIntAmount(amount);

  const useHeroWheel = animated && !reducedMotion && size === 'hero';
  const useLightCountUp = animated && !reducedMotion && size !== 'hero';

  // Hero wheel spins on mount or value change, then collapses to 1 static Text node.
  const [heroWheelActive, setHeroWheelActive] = useState(useHeroWheel);
  const [lastHeroKey, setLastHeroKey] = useState(() => `${targetBigInt.toString()}:${useHeroWheel}`);
  const currentHeroKey = `${targetBigInt.toString()}:${useHeroWheel}`;
  if (currentHeroKey !== lastHeroKey) {
    setLastHeroKey(currentHeroKey);
    if (useHeroWheel && !heroWheelActive) {
      setHeroWheelActive(true);
    } else if (!useHeroWheel && heroWheelActive) {
      setHeroWheelActive(false);
    }
  }

  useEffect(() => {
    if (!useHeroWheel || !heroWheelActive) {
      return;
    }
    const timer = setTimeout(() => {
      setHeroWheelActive(false);
    }, fullSpinOnMount ? HERO_WHEEL_SETTLE_MS : 900);
    return () => clearTimeout(timer);
  }, [useHeroWheel, heroWheelActive, fullSpinOnMount, targetBigInt]);

  const countUpValue = useCountUpAmount(targetBigInt, useLightCountUp, fullSpinOnMount);
  const effectiveAmount = useLightCountUp ? countUpValue : targetBigInt;

  const { digits, isNeg } = formatCurrencyIntegerDigits(effectiveAmount);
  const showMinus = negative || isNeg;
  const prefix = showMinus ? '-Rp ' : 'Rp ';
  const finalFormatted = formatCurrencyIntegerDigits(targetBigInt);
  const fullFormattedText = `${negative || finalFormatted.isNeg ? '-Rp ' : 'Rp '}${finalFormatted.digits}`;

  if (useHeroWheel && heroWheelActive) {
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
          {slots.map((slot, index) =>
            slot.digit !== null ? (
              <DigitWheelColumn
                key={slot.key}
                digit={slot.digit}
                lineHeight={spec.lineHeight}
                fontSize={spec.number}
                fontFamily={spec.family}
                letterSpacing={spec.tracking}
                color={numberColor}
                mountDelayMs={
                  fullSpinOnMount ? Math.min(index * 38, 320) : Math.min(index * 28, 160)
                }
                fullSpinOnMount={fullSpinOnMount}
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
      accessibilityLabel={accessibilityLabel ?? fullFormattedText}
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
});
