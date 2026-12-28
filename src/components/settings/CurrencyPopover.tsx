import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import Animated, {
  Easing,
  Extrapolation,
  type SharedValue,
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { DARK_FOREST_COLORS, FONT_FAMILIES, ICON_STROKE_WIDTH, RADII } from '@/theme/tokens';
import { triggerSelectionHaptic } from '@/utils/haptics';

export interface CurrencyPopoverOption<T extends string> {
  value: T;
  label: string;
}

interface CurrencyPopoverProps<T extends string> {
  visible: boolean;
  top: number;
  rowHeight: number;
  width?: number;
  closeAccessibilityLabel?: string;
  options: readonly CurrencyPopoverOption<T>[];
  selectedValue: T;
  onSelect: (value: T) => void;
  onClose: () => void;
}

const OPEN_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const CLOSE_EASING = Easing.bezier(0.4, 0, 1, 1);
const SLIDE_EASING = Easing.bezier(0.3, 0.05, 0.25, 1);

const POPOVER_WIDTH = 136;
const CONTAINER_PADDING = 10;
const ITEM_HEIGHT = 42;
const ITEM_GAP = 4;
const ROW_STEP = ITEM_HEIGHT + ITEM_GAP;

function orderSelectedFirst<T extends string>(
  options: readonly CurrencyPopoverOption<T>[],
  selectedValue: T,
): CurrencyPopoverOption<T>[] {
  const active = options.find((opt) => opt.value === selectedValue);
  const rest = options.filter((opt) => opt.value !== selectedValue);
  return active ? [active, ...rest] : [...options];
}

interface PopoverOptionItemProps {
  index: number;
  label: string;
  isFirst: boolean;
  sliderIndex: SharedValue<number>;
  openProgress: SharedValue<number>;
  reducedMotion: boolean;
  checked: boolean;
  onPress: () => void;
}

function PopoverOptionItem({
  index,
  label,
  isFirst,
  sliderIndex,
  openProgress,
  reducedMotion,
  checked,
  onPress,
}: PopoverOptionItemProps) {
  const baseTextStyle = useAnimatedStyle(() => {
    const distance = Math.abs(sliderIndex.value - index);
    const highlight = interpolate(
      distance,
      [0, 0.45, 0.95],
      [1, 1, 0],
      Extrapolation.CLAMP,
    );
    return {
      opacity: 1 - highlight,
    };
  });

  const limeTextStyle = useAnimatedStyle(() => {
    const distance = Math.abs(sliderIndex.value - index);
    const highlight = interpolate(
      distance,
      [0, 0.45, 0.95],
      [1, 1, 0],
      Extrapolation.CLAMP,
    );
    return {
      opacity: highlight,
    };
  });

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${interpolate(openProgress.value, [0, 1], [0, 180])}deg` }],
  }));

  const rowRevealStyle = useAnimatedStyle(() => {
    if (isFirst) {
      return { opacity: 1 };
    }
    const p = openProgress.value;
    if (reducedMotion) {
      return { opacity: p };
    }
    return {
      opacity: interpolate(p, [0.16, 0.88, 1], [0, 1, 1]),
      transform: [{ translateY: interpolate(p, [0, 1], [-4, 0]) }],
    };
  });

  return (
    <Animated.View style={rowRevealStyle}>
      <Pressable
        onPress={onPress}
        accessibilityRole="radio"
        accessibilityState={{ checked }}
        accessibilityLabel={label}
      >
        <View style={styles.optionRow}>
          <View style={styles.labelStack}>
            <Animated.Text
              numberOfLines={1}
              style={[styles.optionText, styles.optionTextBase, baseTextStyle]}
            >
              {label}
            </Animated.Text>
            <Animated.Text
              numberOfLines={1}
              accessibilityElementsHidden
              importantForAccessibility="no"
              style={[styles.optionText, styles.optionTextLime, limeTextStyle]}
            >
              {label}
            </Animated.Text>
          </View>
          {isFirst ? (
            <Animated.View style={chevronStyle}>
              <ChevronDown
                size={16}
                color={DARK_FOREST_COLORS.accent.lime}
                strokeWidth={ICON_STROKE_WIDTH}
              />
            </Animated.View>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

export function CurrencyPopover<T extends string>({
  visible,
  top,
  rowHeight,
  width = POPOVER_WIDTH,
  closeAccessibilityLabel = 'Close menu',
  options,
  selectedValue,
  onSelect,
  onClose,
}: CurrencyPopoverProps<T>) {
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const [prevVisible, setPrevVisible] = useState(visible);
  const [orderedOptions, setOrderedOptions] = useState<CurrencyPopoverOption<T>[]>(() =>
    orderSelectedFirst(options, selectedValue),
  );
  const selectingRef = useRef(false);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setMounted(true);
      setOrderedOptions(orderSelectedFirst(options, selectedValue));
    }
  }

  const openProgress = useSharedValue(0);
  const sliderIndex = useSharedValue(0);

  const collapsedHeight = ITEM_HEIGHT + CONTAINER_PADDING * 2 + 2;
  const expandedHeight =
    collapsedHeight + Math.max(0, orderedOptions.length - 1) * ROW_STEP;
  const verticalOffset = Math.round((rowHeight - collapsedHeight) / 2);

  useEffect(() => {
    cancelAnimation(openProgress);

    if (visible) {
      selectingRef.current = false;
      cancelAnimation(sliderIndex);
      sliderIndex.set(0);
      openProgress.set(
        withTiming(1, {
          duration: reducedMotion ? 80 : 220,
          easing: OPEN_EASING,
        }),
      );
      return;
    }

    if (!mounted) {
      return;
    }

    openProgress.set(
      withTiming(
        0,
        {
          duration: reducedMotion ? 60 : 150,
          easing: CLOSE_EASING,
        },
        (finished) => {
          if (finished) {
            runOnJS(setMounted)(false);
          }
        },
      ),
    );
  }, [visible, reducedMotion, openProgress, sliderIndex, mounted]);

  const finishSelection = (value: T) => {
    selectingRef.current = false;
    onSelect(value);
    onClose();
  };

  const handlePressOption = (option: CurrencyPopoverOption<T>, index: number) => {
    if (selectingRef.current) {
      return;
    }
    triggerSelectionHaptic();

    if (index === 0 || reducedMotion) {
      if (option.value !== selectedValue) {
        onSelect(option.value);
      }
      onClose();
      return;
    }

    selectingRef.current = true;
    const slideDuration = 180 + index * 145;
    sliderIndex.set(
      withSequence(
        withTiming(index, {
          duration: slideDuration,
          easing: SLIDE_EASING,
        }),
        withDelay(
          200,
          withTiming(index, { duration: 1 }, (finished) => {
            if (finished) {
              runOnJS(finishSelection)(option.value);
            }
          }),
        ),
      ),
    );
  };

  const containerStyle = useAnimatedStyle(() => {
    const p = openProgress.value;
    if (reducedMotion) {
      return {
        height: expandedHeight,
        opacity: p,
      };
    }
    return {
      height: interpolate(p, [0, 1], [collapsedHeight, expandedHeight]),
      opacity: interpolate(p, [0, 0.2, 1], [0, 1, 1]),
    };
  });

  const sliderBarStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sliderIndex.value * ROW_STEP }],
  }));

  if (!mounted || orderedOptions.length === 0) {
    return null;
  }

  return (
    <>
      <Pressable
        onPress={() => {
          if (selectingRef.current) return;
          triggerSelectionHaptic();
          onClose();
        }}
        accessibilityRole="button"
        accessibilityLabel={closeAccessibilityLabel}
        style={styles.dismissLayer}
      />

      <Animated.View
        style={[
          styles.container,
          { top: top + verticalOffset, width },
          containerStyle,
        ]}
      >
        <View style={styles.list}>
          <Animated.View
            pointerEvents="none"
            style={[styles.sliderBar, sliderBarStyle]}
          />

          {orderedOptions.map((option, index) => (
            <PopoverOptionItem
              key={option.value}
              index={index}
              label={option.label}
              isFirst={index === 0}
              sliderIndex={sliderIndex}
              openProgress={openProgress}
              reducedMotion={reducedMotion}
              checked={option.value === selectedValue}
              onPress={() => handlePressOption(option, index)}
            />
          ))}
        </View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  dismissLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 40,
  },
  container: {
    position: 'absolute',
    right: 8,
    width: POPOVER_WIDTH,
    zIndex: 50,
    overflow: 'hidden',
    padding: CONTAINER_PADDING,
    borderRadius: RADII.card,
    borderWidth: 1,
    borderColor: DARK_FOREST_COLORS.border.subtle,
    backgroundColor: DARK_FOREST_COLORS.bg.surfaceSecondary,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 10,
  },
  list: {
    position: 'relative',
    gap: ITEM_GAP,
  },
  sliderBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: ITEM_HEIGHT,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: DARK_FOREST_COLORS.border.subtle,
    backgroundColor: DARK_FOREST_COLORS.bg.surface,
  },
  optionRow: {
    height: ITEM_HEIGHT,
    paddingHorizontal: 14,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  labelStack: {
    position: 'relative',
  },
  optionText: {
    fontFamily: FONT_FAMILIES.sansSemiBold,
    fontSize: 14,
    lineHeight: 20,
  },
  optionTextBase: {
    color: DARK_FOREST_COLORS.text.primary,
  },
  optionTextLime: {
    position: 'absolute',
    top: 0,
    left: 0,
    color: DARK_FOREST_COLORS.accent.lime,
  },
});
