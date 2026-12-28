import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Info, LogOut, ShieldCheck, SlidersHorizontal } from 'lucide-react-native';
import { SettingsRow } from '@/components/settings/SettingsRow';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useAuth } from '@/hooks/useAuth';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { triggerNotificationHaptic, triggerSelectionHaptic } from '@/utils/haptics';
import { getSettingsStrings } from '@/utils/preferences';

export default function SettingsScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const language = usePreferencesStore((s) => s.language);

  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const strings = getSettingsStrings(language);

  const handleConfirmSignOut = async () => {
    setSignOutError(null);
    setSigningOut(true);
    try {
      const result = await signOut();
      if (result.error) {
        setSignOutError(result.error);
        triggerNotificationHaptic('error');
        return;
      }
      triggerNotificationHaptic('success');
      router.replace('/(tabs)/profile');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <Stack.Screen options={{ title: strings.settingsTitle }} />
      <View className="gap-6">
        <FadeInEntrance delay={0}>
          <View className="overflow-hidden rounded-card border border-border-subtle bg-surface">
            <SettingsRow
              icon={
                <SlidersHorizontal
                  size={18}
                  color={DARK_FOREST_COLORS.accent.sky}
                  strokeWidth={ICON_STROKE_WIDTH}
                />
              }
              label={strings.preferencesSection}
              chevron="right"
              onPress={() => {
                triggerSelectionHaptic();
                router.push('/settings/preferences');
              }}
            />

            {user ? (
              <>
                <View className="h-[1px] bg-border-subtle" />
                <SettingsRow
                  icon={
                    <ShieldCheck
                      size={18}
                      color={DARK_FOREST_COLORS.accent.sky}
                      strokeWidth={ICON_STROKE_WIDTH}
                    />
                  }
                  label={strings.accountSecuritySection}
                  chevron="right"
                  onPress={() => {
                    triggerSelectionHaptic();
                    router.push('/settings/account-security');
                  }}
                />
              </>
            ) : null}

            <View className="h-[1px] bg-border-subtle" />

            <SettingsRow
              icon={
                <Info
                  size={18}
                  color={DARK_FOREST_COLORS.accent.sky}
                  strokeWidth={ICON_STROKE_WIDTH}
                />
              }
              label={strings.aboutSection}
              chevron="right"
              onPress={() => {
                triggerSelectionHaptic();
                router.push('/settings/about');
              }}
            />
          </View>
        </FadeInEntrance>

        {user ? (
          <FadeInEntrance delay={80}>
            <View className="gap-2.5">
              {!confirmingSignOut ? (
                <Button
                  label={strings.signOutLabel}
                  variant="forest"
                  fullWidth
                  icon={
                    <LogOut
                      size={18}
                      color={DARK_FOREST_COLORS.text.primary}
                      strokeWidth={ICON_STROKE_WIDTH}
                    />
                  }
                  onPress={() => {
                    triggerSelectionHaptic();
                    setSignOutError(null);
                    setConfirmingSignOut(true);
                  }}
                />
              ) : (
                <Card variant="surface" className="gap-3">
                  <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                    {strings.signOutConfirmHint}
                  </Text>
                  {signOutError ? (
                    <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                      {signOutError}
                    </Text>
                  ) : null}
                  <View className="flex-row gap-2.5">
                    <View className="flex-1">
                      <Button
                        label={signingOut ? strings.signingOutLabel : strings.confirmSignOutLabel}
                        variant="white"
                        fullWidth
                        disabled={signingOut}
                        onPress={handleConfirmSignOut}
                      />
                    </View>
                    <Button
                      label={strings.cancelLabel}
                      variant="forest"
                      haptic={false}
                      disabled={signingOut}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setConfirmingSignOut(false);
                        setSignOutError(null);
                      }}
                    />
                  </View>
                </Card>
              )}
            </View>
          </FadeInEntrance>
        ) : null}
      </View>
    </ScreenContainer>
  );
}
