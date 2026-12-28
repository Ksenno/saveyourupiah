import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { KeyRound, Mail, Trash2 } from 'lucide-react-native';
import { SettingsRow } from '@/components/settings/SettingsRow';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AnimatedAccordion, FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { triggerNotificationHaptic, triggerSelectionHaptic } from '@/utils/haptics';
import { getSettingsStrings, validatePasswordChange } from '@/utils/preferences';

function formatProviderName(raw: unknown): string {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return 'Email & Password';
  }
  if (raw === 'email') {
    return 'Email & Password';
  }
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export default function AccountSettingsScreen() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const language = usePreferencesStore((s) => s.language);
  const strings = getSettingsStrings(language);

  const [passwordExpanded, setPasswordExpanded] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const [deleteExpanded, setDeleteExpanded] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);

  const handleUpdatePassword = async () => {
    setPasswordError(null);
    setPasswordSuccess(null);

    const validationError = validatePasswordChange(newPassword, confirmPassword, language);
    if (validationError) {
      setPasswordError(validationError);
      triggerNotificationHaptic('error');
      return;
    }

    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPasswordError(error.message);
        triggerNotificationHaptic('error');
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(strings.passwordUpdatedSuccess);
      triggerNotificationHaptic('success');
    } finally {
      setSavingPassword(false);
    }
  };

  if (isLoading) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <Stack.Screen options={{ title: strings.accountScreenTitle }} />
        <LoadingSkeleton rows={3} />
      </ScreenContainer>
    );
  }

  if (!user) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <Stack.Screen options={{ title: strings.accountScreenTitle }} />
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

  const emailVerified = Boolean(user.email_confirmed_at);
  const providerLabel = formatProviderName(user.app_metadata?.provider);
  const canConfirmDelete = deleteConfirmText.trim().toUpperCase() === 'DELETE';

  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <Stack.Screen options={{ title: strings.accountScreenTitle }} />
      <View className="gap-6">
        <FadeInEntrance delay={0}>
          <View className="gap-2.5">
            <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
              {strings.linkedEmailTitle}
            </Text>
            <Card variant="surface" className="gap-3">
              <View className="flex-row items-center gap-3">
                <View
                  className="h-9 w-9 items-center justify-center rounded-input border border-border-subtle bg-surface-secondary"
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                >
                  <Mail
                    size={18}
                    color={DARK_FOREST_COLORS.accent.sky}
                    strokeWidth={ICON_STROKE_WIDTH}
                  />
                </View>
                <View className="flex-1 gap-0.5">
                  <Text className="text-[15px] font-medium leading-[22px] text-ink-primary">
                    {user.email ?? '—'}
                  </Text>
                  <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                    {strings.providerLabel}: {providerLabel}
                  </Text>
                </View>
                <StatusPill
                  label={emailVerified ? strings.emailVerified : strings.emailUnverified}
                  tone={emailVerified ? 'sky' : 'darkSky'}
                />
              </View>
            </Card>
          </View>
        </FadeInEntrance>

        <FadeInEntrance delay={60}>
          <View className="overflow-hidden rounded-card border border-border-subtle bg-surface">
            <SettingsRow
              icon={
                <KeyRound
                  size={18}
                  color={DARK_FOREST_COLORS.accent.sky}
                  strokeWidth={ICON_STROKE_WIDTH}
                />
              }
              label={strings.changePasswordTitle}
              chevron={passwordExpanded ? 'up' : 'down'}
              accessibilityExpanded={passwordExpanded}
              onPress={() => {
                triggerSelectionHaptic();
                setPasswordExpanded((prev) => !prev);
                setDeleteExpanded(false);
                setPasswordError(null);
              }}
            />
            <AnimatedAccordion expanded={passwordExpanded}>
              <View className="gap-4 border-t border-border-subtle px-4 py-4">
                <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                  {strings.changePasswordHint}
                </Text>

                <View className="gap-1.5">
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                    {strings.newPasswordLabel}
                  </Text>
                  <TextInput
                    value={newPassword}
                    onChangeText={(text) => {
                      setNewPassword(text);
                      if (passwordError) setPasswordError(null);
                      if (passwordSuccess) setPasswordSuccess(null);
                    }}
                    placeholder={strings.newPasswordPlaceholder}
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    secureTextEntry
                    autoCapitalize="none"
                    accessibilityLabel={strings.newPasswordLabel}
                    className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                </View>

                <View className="gap-1.5">
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                    {strings.confirmPasswordLabel}
                  </Text>
                  <TextInput
                    value={confirmPassword}
                    onChangeText={(text) => {
                      setConfirmPassword(text);
                      if (passwordError) setPasswordError(null);
                      if (passwordSuccess) setPasswordSuccess(null);
                    }}
                    placeholder={strings.confirmPasswordPlaceholder}
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    secureTextEntry
                    autoCapitalize="none"
                    accessibilityLabel={strings.confirmPasswordLabel}
                    className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                </View>

                {passwordError ? (
                  <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                    {passwordError}
                  </Text>
                ) : null}
                {passwordSuccess ? (
                  <Text className="text-[13px] font-medium leading-[18px] text-accent-sky">
                    {passwordSuccess}
                  </Text>
                ) : null}

                <Button
                  label={savingPassword ? strings.updatingPasswordCta : strings.updatePasswordCta}
                  variant="lime"
                  fullWidth
                  disabled={savingPassword}
                  onPress={handleUpdatePassword}
                />
              </View>
            </AnimatedAccordion>
          </View>
        </FadeInEntrance>

        <FadeInEntrance delay={120}>
          <View className="overflow-hidden rounded-card border border-status-error/40 bg-surface-secondary">
            <SettingsRow
              icon={
                <Trash2
                  size={18}
                  color={DARK_FOREST_COLORS.status.error}
                  strokeWidth={ICON_STROKE_WIDTH}
                />
              }
              label={strings.deleteAccountTitle}
              subtitle={strings.deleteAccountSubtitle}
              destructive
              chevron={deleteExpanded ? 'up' : 'down'}
              accessibilityExpanded={deleteExpanded}
              onPress={() => {
                triggerSelectionHaptic();
                setDeleteExpanded((prev) => !prev);
                setPasswordExpanded(false);
                setDeleteNotice(null);
              }}
            />
            <AnimatedAccordion expanded={deleteExpanded}>
              <View className="gap-3 border-t border-border-subtle px-4 py-4">
                <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                  {strings.deleteAccountImpact}
                </Text>
                <View className="gap-1.5">
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                    {strings.deleteConfirmPrompt}
                  </Text>
                  <TextInput
                    value={deleteConfirmText}
                    onChangeText={(text) => {
                      setDeleteConfirmText(text);
                      if (deleteNotice) setDeleteNotice(null);
                    }}
                    placeholder={strings.deleteConfirmPlaceholder}
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    accessibilityLabel={strings.deleteConfirmPrompt}
                    className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                </View>

                {deleteNotice ? (
                  <View className="rounded-input border border-border-subtle bg-canvas p-3">
                    <Text className="text-[13px] font-normal leading-[18px] text-accent-sky">
                      {deleteNotice}
                    </Text>
                  </View>
                ) : null}

                <Button
                  label={strings.deleteAccountCta}
                  variant="forest"
                  fullWidth
                  disabled={!canConfirmDelete}
                  onPress={() => {
                    triggerNotificationHaptic('warning');
                    setDeleteNotice(strings.deletePendingNotice);
                  }}
                />
              </View>
            </AnimatedAccordion>
          </View>
        </FadeInEntrance>
      </View>
    </ScreenContainer>
  );
}
