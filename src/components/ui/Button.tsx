import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { triggerImpactHaptic } from '@/utils/haptics';

export type ButtonVariant = 'lime' | 'white' | 'forest' | 'sky';
export type ButtonSize = 'default' | 'compact';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  icon?: React.ReactNode;
  accessibilityLabel?: string;
  fullWidth?: boolean;
  haptic?: boolean;
}

const CONTAINER_VARIANT: Record<ButtonVariant, string> = {
  lime: 'bg-accent-lime',
  white: 'bg-ink-primary',
  forest: 'bg-surface border border-border-subtle',
  sky: 'bg-accent-sky',
};

const TEXT_VARIANT: Record<ButtonVariant, string> = {
  lime: 'text-ink-on-lime',
  white: 'text-ink-on-white',
  forest: 'text-ink-primary',
  sky: 'text-ink-on-sky',
};

const PRESS_SPRING = {
  damping: 20,
  stiffness: 360,
} as const;

export function Button({
  label,
  onPress,
  variant = 'lime',
  size = 'default',
  disabled = false,
  icon,
  accessibilityLabel,
  fullWidth = false,
  haptic = true,
}: ButtonProps) {
  const reducedMotion = useReducedMotion();
  const pressScale = useSharedValue(1);
  const pressOpacity = useSharedValue(1);

  const sizeClass =
    size === 'compact' ? 'min-h-[44px] px-4 rounded-pill' : 'min-h-[48px] px-5 rounded-card';
  const widthClass = fullWidth ? 'w-full' : 'self-start';

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: pressOpacity.value,
    transform: [{ scale: reducedMotion ? 1 : pressScale.value }],
  }));

  const handlePressIn = () => {
    if (disabled) {
      return;
    }
    if (haptic) {
      triggerImpactHaptic('light');
    }
    if (reducedMotion) {
      pressOpacity.set(withTiming(0.86, { duration: 70 }));
    } else {
      pressScale.set(withSpring(0.96, PRESS_SPRING));
      pressOpacity.set(withTiming(0.92, { duration: 70 }));
    }
  };

  const handlePressOut = () => {
    if (reducedMotion) {
      pressOpacity.set(withTiming(1, { duration: 70 }));
    } else {
      pressScale.set(withSpring(1, PRESS_SPRING));
      pressOpacity.set(withTiming(1, { duration: 100 }));
    }
  };

  return (
    <Animated.View className={widthClass} style={animatedStyle}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled }}
        className={`flex-row items-center justify-center ${sizeClass} ${widthClass} ${CONTAINER_VARIANT[variant]} ${disabled ? 'opacity-50' : ''}`.trim()}
      >
        {icon ? (
          <View className="mr-2" accessibilityElementsHidden importantForAccessibility="no">
            {icon}
          </View>
        ) : null}
        <Text
          className={`font-display text-[15px] leading-[20px] ${TEXT_VARIANT[variant]}`}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}
