import React from 'react';
import { View, type ViewProps } from 'react-native';

export type CardVariant = 'surface' | 'secondary' | 'focalLime';

interface CardProps extends ViewProps {
  variant?: CardVariant;
  children: React.ReactNode;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  surface: 'bg-surface border border-border-subtle rounded-card p-4',
  secondary: 'bg-surface-secondary border border-border-subtle rounded-card p-4',
  focalLime: 'bg-accent-lime rounded-hero p-5',
};

export function Card({ variant = 'surface', className = '', children, ...props }: CardProps) {
  return (
    <View className={`${VARIANT_CLASSES[variant]} ${className}`.trim()} {...props}>
      {children}
    </View>
  );
}
