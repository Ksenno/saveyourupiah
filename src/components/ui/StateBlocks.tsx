import React from 'react';
import { Text, View } from 'react-native';
import { AlertCircle } from 'lucide-react-native';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { Button } from './Button';
import { Card } from './Card';

interface EmptyStateCardProps {
  title: string;
  description: string;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  primaryVariant?: 'lime' | 'white' | 'forest';
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}

export function EmptyStateCard({
  title,
  description,
  primaryActionLabel,
  onPrimaryAction,
  primaryVariant = 'lime',
  secondaryActionLabel,
  onSecondaryAction,
}: EmptyStateCardProps) {
  return (
    <Card variant="surface" className="gap-4 p-5">
      <View className="gap-1.5">
        <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
          {title}
        </Text>
        <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
          {description}
        </Text>
      </View>
      {(primaryActionLabel && onPrimaryAction) || (secondaryActionLabel && onSecondaryAction) ? (
        <View className="gap-2.5">
          {primaryActionLabel && onPrimaryAction ? (
            <Button
              label={primaryActionLabel}
              onPress={onPrimaryAction}
              variant={primaryVariant}
              fullWidth
            />
          ) : null}
          {secondaryActionLabel && onSecondaryAction ? (
            <Button
              label={secondaryActionLabel}
              onPress={onSecondaryAction}
              variant="white"
              fullWidth
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

interface LoadingSkeletonProps {
  rows?: number;
}

// Static matte placeholders aligned with MOTION 1 (no endless pulsing loops).
export function LoadingSkeleton({ rows = 3 }: LoadingSkeletonProps) {
  return (
    <View className="gap-2.5" accessibilityLabel="Loading content">
      {Array.from({ length: rows }).map((_, idx) => (
        <View
          key={idx}
          className="rounded-card border border-border-subtle bg-surface-secondary p-4"
        >
          <View className="h-4 w-2/5 rounded bg-surface" />
          <View className="mt-2.5 h-3 w-3/4 rounded bg-surface" />
        </View>
      ))}
    </View>
  );
}

interface ErrorStateCardProps {
  message: string;
  onRetry: () => void;
  retryLabel?: string;
}

export function ErrorStateCard({
  message,
  onRetry,
  retryLabel = 'Retry',
}: ErrorStateCardProps) {
  return (
    <Card variant="surface" className="gap-4 border-status-error p-5">
      <View className="flex-row items-start gap-3">
        <View className="pt-0.5" accessibilityElementsHidden importantForAccessibility="no">
          <AlertCircle
            size={20}
            color={DARK_FOREST_COLORS.status.error}
            strokeWidth={ICON_STROKE_WIDTH}
          />
        </View>
        <View className="flex-1 gap-1">
          <Text className="font-display text-[15px] leading-[22px] text-status-error">
            Something went wrong
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            {message}
          </Text>
        </View>
      </View>
      <Button label={retryLabel} onPress={onRetry} variant="white" size="compact" />
    </Card>
  );
}
