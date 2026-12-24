import React from 'react';
import { Text, View } from 'react-native';

export type StatusPillTone = 'sky' | 'darkSky' | 'error';

interface StatusPillProps {
  label: string;
  tone?: StatusPillTone;
}

const PILL_CONTAINER: Record<StatusPillTone, string> = {
  sky: 'bg-accent-sky',
  darkSky: 'bg-canvas border border-border-subtle',
  error: 'bg-canvas border border-status-error',
};

const PILL_TEXT: Record<StatusPillTone, string> = {
  sky: 'text-ink-on-sky',
  darkSky: 'text-accent-sky',
  error: 'text-status-error',
};

export function StatusPill({ label, tone = 'sky' }: StatusPillProps) {
  return (
    <View className={`self-start rounded-pill px-2.5 py-1 ${PILL_CONTAINER[tone]}`}>
      <Text
        className={`text-[11px] font-semibold leading-[14px] tracking-[0.33px] ${PILL_TEXT[tone]}`}
      >
        {label}
      </Text>
    </View>
  );
}
