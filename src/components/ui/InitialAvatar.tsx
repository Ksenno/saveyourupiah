import React from 'react';
import { Text, View } from 'react-native';

interface InitialAvatarProps {
  initials: string;
  size?: 36 | 40 | 52;
  selected?: boolean;
  accessibilityLabel?: string;
}

export function InitialAvatar({
  initials,
  size = 40,
  selected = false,
  accessibilityLabel,
}: InitialAvatarProps) {
  const fontSize = size === 52 ? 18 : size === 40 ? 14 : 12;
  const label = initials.slice(0, 2).toUpperCase();

  return (
    <View
      accessible={Boolean(accessibilityLabel)}
      accessibilityLabel={accessibilityLabel}
      className={`items-center justify-center rounded-pill ${
        selected ? 'bg-accent-lime' : 'bg-canvas border border-border-subtle'
      }`}
      style={{ width: size, height: size }}
    >
      <Text
        className={selected ? 'font-bold text-ink-on-lime' : 'font-medium text-ink-primary'}
        style={{ fontSize }}
      >
        {label}
      </Text>
    </View>
  );
}
