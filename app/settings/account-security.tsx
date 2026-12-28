import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Shield, UserCog } from 'lucide-react-native';
import { SettingsRow } from '@/components/settings/SettingsRow';
import { AnimatedAccordion, FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { useAuth } from '@/hooks/useAuth';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { triggerSelectionHaptic } from '@/utils/haptics';
import { getSettingsStrings } from '@/utils/preferences';

export default function AccountSecurityScreen() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const language = usePreferencesStore((s) => s.language);
  const strings = getSettingsStrings(language);
  const [securityExpanded, setSecurityExpanded] = useState(false);

  if (isLoading) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <Stack.Screen options={{ title: strings.accountSecuritySection }} />
        <LoadingSkeleton rows={2} />
      </ScreenContainer>
    );
  }

  if (!user) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <Stack.Screen options={{ title: strings.accountSecuritySection }} />
        <EmptyStateCard
          title={strings.signInRequiredTitle}
          description={strings.signInRequiredDesc}
          primaryActionLabel={strings.signInOnProfileCta}
          primaryVariant="lime"
          onPrimaryAction={() => router.replace('/(tabs)/profile')}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <Stack.Screen options={{ title: strings.accountSecuritySection }} />
      <FadeInEntrance delay={0}>
        <View className="overflow-hidden rounded-card border border-border-subtle bg-surface">
          <SettingsRow
            icon={
              <UserCog
                size={18}
                color={DARK_FOREST_COLORS.accent.sky}
                strokeWidth={ICON_STROKE_WIDTH}
              />
            }
            label={strings.accountLabel}
            subtitle={strings.accountSubtitle}
            chevron="right"
            onPress={() => {
              triggerSelectionHaptic();
              router.push('/settings/account');
            }}
          />
          <View className="h-[1px] bg-border-subtle" />
          <SettingsRow
            icon={
              <Shield
                size={18}
                color={DARK_FOREST_COLORS.accent.sky}
                strokeWidth={ICON_STROKE_WIDTH}
              />
            }
            label={strings.securityLabel}
            subtitle={strings.securitySubtitle}
            badge={strings.comingSoonBadge}
            chevron={securityExpanded ? 'up' : 'down'}
            accessibilityExpanded={securityExpanded}
            onPress={() => {
              triggerSelectionHaptic();
              setSecurityExpanded((prev) => !prev);
            }}
          />
          <AnimatedAccordion expanded={securityExpanded}>
            <View className="border-t border-border-subtle bg-surface-secondary px-4 py-3">
              <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                {strings.securityHint}
              </Text>
            </View>
          </AnimatedAccordion>
        </View>
      </FadeInEntrance>
    </ScreenContainer>
  );
}
