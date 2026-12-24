import React from 'react';
import { Pressable, Text, View } from 'react-native';

export type ButtonVariant = 'lime' | 'white' | 'forest' | 'sky';
export type ButtonSize = 'default' | 'compact';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  icon?: React.ReactNode;
  accessibilityLabel?: string;
  fullWidth?: boolean;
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

export function Button({
  label,
  onPress,
  variant = 'lime',
  size = 'default',
  disabled = false,
  icon,
  accessibilityLabel,
  fullWidth = false,
}: ButtonProps) {
  const sizeClass = size === 'compact' ? 'min-h-[44px] px-4 rounded-pill' : 'min-h-[48px] px-5 rounded-card';
  const widthClass = fullWidth ? 'w-full' : 'self-start';

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      className={`flex-row items-center justify-center ${sizeClass} ${widthClass} ${CONTAINER_VARIANT[variant]} ${disabled ? 'opacity-50' : ''}`.trim()}
      style={({ pressed }) => [
        pressed && !disabled ? { opacity: 0.86, transform: [{ scale: 0.99 }] } : undefined,
      ]}
    >
      {icon ? (
        <View className="mr-2" accessibilityElementsHidden importantForAccessibility="no">
          {icon}
        </View>
      ) : null}
      <Text
        className={`text-[15px] font-semibold leading-[20px] ${TEXT_VARIANT[variant]}`}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}
