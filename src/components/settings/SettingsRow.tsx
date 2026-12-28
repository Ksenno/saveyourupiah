import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronDown, ChevronRight, ChevronUp } from 'lucide-react-native';
import { StatusPill } from '@/components/ui/StatusPill';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';

interface SettingsRowProps {
  icon: React.ReactNode;
  label: string;
  subtitle?: string;
  value?: string;
  badge?: string;
  chevron?: 'right' | 'down' | 'up' | 'none';
  destructive?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityExpanded?: boolean;
  onPress?: () => void;
}

export function SettingsRow({
  icon,
  label,
  subtitle,
  value,
  badge,
  chevron = 'none',
  destructive = false,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  accessibilityExpanded,
  onPress,
}: SettingsRowProps) {
  const interactive = Boolean(onPress) && !disabled;

  const content = (
    <View className="min-h-[56px] flex-row items-center gap-3 px-4 py-3">
      <View
        className="h-9 w-9 items-center justify-center rounded-input border border-border-subtle bg-surface-secondary"
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {icon}
      </View>

      <View className="flex-1 gap-0.5">
        <Text
          className={`text-[15px] font-medium leading-[22px] ${
            destructive ? 'text-status-error' : 'text-ink-primary'
          }`}
        >
          {label}
        </Text>
        {subtitle ? (
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View className="flex-row items-center gap-2">
        {value ? (
          <Text className="text-[13px] font-medium leading-[18px] text-ink-secondary">
            {value}
          </Text>
        ) : null}
        {badge ? <StatusPill label={badge} tone="darkSky" /> : null}
        {chevron === 'right' ? (
          <ChevronRight
            size={18}
            color={DARK_FOREST_COLORS.text.secondary}
            strokeWidth={ICON_STROKE_WIDTH}
          />
        ) : chevron === 'down' ? (
          <ChevronDown
            size={18}
            color={DARK_FOREST_COLORS.text.secondary}
            strokeWidth={ICON_STROKE_WIDTH}
          />
        ) : chevron === 'up' ? (
          <ChevronUp
            size={18}
            color={DARK_FOREST_COLORS.text.secondary}
            strokeWidth={ICON_STROKE_WIDTH}
          />
        ) : null}
      </View>
    </View>
  );

  if (!interactive) {
    return (
      <View accessibilityLabel={accessibilityLabel ?? label} className={disabled ? 'opacity-60' : ''}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={
        accessibilityExpanded !== undefined ? { expanded: accessibilityExpanded } : undefined
      }
      className="active:bg-surface-secondary"
    >
      {content}
    </Pressable>
  );
}
