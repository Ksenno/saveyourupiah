import React from 'react';
import { Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import { Card } from '@/components/ui/Card';
import { FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { getSettingsStrings } from '@/utils/preferences';

export default function AboutScreen() {
  const language = usePreferencesStore((s) => s.language);
  const strings = getSettingsStrings(language);
  const version = Constants.expoConfig?.version ?? '0.1.0';
  const bundleId = Constants.expoConfig?.ios?.bundleIdentifier ?? 'com.saveyourupiah.app';

  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <Stack.Screen options={{ title: strings.aboutSection }} />
      <FadeInEntrance delay={0}>
        <View className="gap-2.5">
          <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
            {strings.appInfoTitle}
          </Text>
          <Card variant="surface" className="gap-2.5">
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                {strings.appNameLabel}
              </Text>
              <Text className="text-[15px] font-medium leading-[22px] text-ink-primary">
                saveyourupiah
              </Text>
            </View>
            <View className="h-[1px] bg-border-subtle" />
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                {strings.versionLabel}
              </Text>
              <Text className="tabular-nums text-[15px] font-medium leading-[22px] text-ink-primary">
                v{version}
              </Text>
            </View>
            <View className="h-[1px] bg-border-subtle" />
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                {strings.bundleIdLabel}
              </Text>
              <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                {bundleId}
              </Text>
            </View>
          </Card>
        </View>
      </FadeInEntrance>
    </ScreenContainer>
  );
}
