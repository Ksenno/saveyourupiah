import React, { useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { DARK_FOREST_COLORS } from '@/theme/tokens';
import { triggerSelectionHaptic } from '@/utils/haptics';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SlidingSegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accent?: 'lime' | 'surface';
  accessibilityLabel?: string;
}

const SLIDE_SPRING = {
  damping: 22,
  stiffness: 280,
  mass: 0.8,
} as const;

export function resolveSegmentedIndex<T extends string>(
  options: readonly SegmentedOption<T>[],
  value: T,
): number {
  const index = options.findIndex((option) => option.value === value);
  return index >= 0 ? index : 0;
}

export function SlidingSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accent = 'lime',
  accessibilityLabel,
}: SlidingSegmentedControlProps<T>) {
  const reducedMotion = useReducedMotion();
  const [innerWidth, setInnerWidth] = useState(0);
  const initializedRef = useRef(false);
  const lastIndexRef = useRef<number | null>(null);
  const pillX = useSharedValue(0);

  const count = options.length;
  const activeIndex = resolveSegmentedIndex(options, value);
  const segmentWidth = count > 0 && innerWidth > 0 ? innerWidth / count : 0;

  useEffect(() => {
    if (segmentWidth <= 0) {
      return;
    }
    const targetX = activeIndex * segmentWidth;

    if (!initializedRef.current || lastIndexRef.current === activeIndex) {
      initializedRef.current = true;
      lastIndexRef.current = activeIndex;
      pillX.set(targetX);
      return;
    }

    lastIndexRef.current = activeIndex;
    pillX.set(
      reducedMotion
        ? withTiming(targetX, { duration: 80 })
        : withSpring(targetX, SLIDE_SPRING),
    );
  }, [activeIndex, segmentWidth, reducedMotion, pillX]);

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
  }));

  const handleTrackLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && nextWidth !== innerWidth) {
      setInnerWidth(nextWidth);
    }
  };

  if (count === 0) {
    return null;
  }

  const pillBackgroundColor =
    accent === 'lime' ? DARK_FOREST_COLORS.accent.lime : DARK_FOREST_COLORS.bg.surface;
  const activeTextClass = accent === 'lime' ? 'text-ink-on-lime' : 'text-ink-primary';

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      className="rounded-input border border-border-subtle bg-surface-secondary p-1"
    >
      <View onLayout={handleTrackLayout} className="relative flex-row items-center">
        {segmentWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                width: segmentWidth,
                borderRadius: 7,
                backgroundColor: pillBackgroundColor,
                borderWidth: accent === 'surface' ? 1 : 0,
                borderColor:
                  accent === 'surface' ? DARK_FOREST_COLORS.border.subtle : 'transparent',
              },
              pillAnimatedStyle,
            ]}
          />
        ) : null}

        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => {
                if (option.value !== value) {
                  triggerSelectionHaptic();
                  onChange(option.value);
                }
              }}
              accessibilityRole="tab"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              className="min-h-[44px] flex-1 items-center justify-center rounded-[7px] px-3"
            >
              <Text
                numberOfLines={1}
                className={`text-[13px] leading-[18px] ${
                  selected
                    ? `font-sans-semibold ${activeTextClass}`
                    : 'font-sans-medium text-ink-secondary'
                }`}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
