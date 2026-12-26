import React, { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Constants from 'expo-constants';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { InitialAvatar } from '@/components/ui/InitialAvatar';
import { AnimatedAccordion, FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { SlidingSegmentedControl } from '@/components/ui/SlidingSegmentedControl';
import { ErrorStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/hooks/useAuth';
import {
  checkUsernameAvailability,
  createUuid,
  fetchMyProfile,
  normalizeUsername,
  updateMyProfile,
  validateUsernameFormat,
  type PayoutMethod,
} from '@/lib/api/profile';
import { DARK_FOREST_COLORS } from '@/theme/tokens';
import { triggerNotificationHaptic, triggerSelectionHaptic } from '@/utils/haptics';

const AUTH_MODE_OPTIONS = [
  { value: 'signin', label: 'Sign In' },
  { value: 'signup', label: 'Create Account' },
] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SY';
  if (parts.length === 1) return (parts[0] ?? 'SY').slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
}

function AuthFormCard() {
  const { signInWithEmail, signUpWithEmail } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [availabilityLookup, setAvailabilityLookup] = useState<{
    username: string;
    status: 'available' | 'taken' | 'error';
  } | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const cleanUsername = normalizeUsername(username);
  const usernameFormatError =
    mode === 'signup' && cleanUsername ? validateUsernameFormat(cleanUsername) : null;
  const shouldCheckUsername = mode === 'signup' && Boolean(cleanUsername) && !usernameFormatError;

  const usernameStatus: 'idle' | 'invalid' | 'checking' | 'available' | 'taken' | 'error' =
    !cleanUsername
      ? 'idle'
      : usernameFormatError
        ? 'invalid'
        : availabilityLookup?.username === cleanUsername
          ? availabilityLookup.status
          : 'checking';

  const usernameError =
    usernameStatus === 'invalid'
      ? usernameFormatError
      : usernameStatus === 'taken'
        ? `@${cleanUsername} is already taken.`
        : usernameStatus === 'error'
          ? 'Could not check username right now.'
          : null;

  useEffect(() => {
    if (!shouldCheckUsername) {
      return;
    }

    let cancelled = false;
    const target = cleanUsername;

    const timer = setTimeout(() => {
      checkUsernameAvailability(target)
        .then((result) => {
          if (cancelled) return;
          setAvailabilityLookup({
            username: target,
            status: result.available ? 'available' : 'taken',
          });
        })
        .catch(() => {
          if (cancelled) return;
          setAvailabilityLookup({
            username: target,
            status: 'error',
          });
        });
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shouldCheckUsername, cleanUsername]);

  const handleSubmit = async () => {
    setErrorMessage(null);
    setInfoMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Enter both your email address and password.');
      triggerNotificationHaptic('error');
      return;
    }
    if (mode === 'signup') {
      const formatError = validateUsernameFormat(cleanUsername);
      if (formatError) {
        setErrorMessage(formatError);
        triggerNotificationHaptic('error');
        return;
      }
      if (usernameStatus === 'taken') {
        setErrorMessage(`@${cleanUsername} is already taken. Choose another username.`);
        triggerNotificationHaptic('error');
        return;
      }
      if (password.length < 6) {
        setErrorMessage('Password must be at least 6 characters.');
        triggerNotificationHaptic('error');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const result = await signInWithEmail(email, password);
        if (result.error) {
          setErrorMessage(result.error);
          triggerNotificationHaptic('error');
        } else {
          triggerNotificationHaptic('success');
        }
      } else {
        const result = await signUpWithEmail(email, password, {
          fullName,
          username: cleanUsername,
        });
        if (result.error) {
          setErrorMessage(result.error);
          triggerNotificationHaptic('error');
        } else {
          triggerNotificationHaptic('success');
          if (result.needsEmailConfirmation) {
            setInfoMessage('Check your email to confirm your account, then sign in here.');
          }
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const signupBlocked =
    mode === 'signup' &&
    (usernameStatus === 'checking' ||
      usernameStatus === 'invalid' ||
      usernameStatus === 'taken' ||
      normalizeUsername(username).length === 0);

  return (
    <Card variant="surface" className="gap-4">
      <View>
        <SlidingSegmentedControl
          options={AUTH_MODE_OPTIONS}
          value={mode}
          onChange={(nextMode) => {
            setMode(nextMode);
            setErrorMessage(null);
            setInfoMessage(null);
          }}
          accent="lime"
          accessibilityLabel="Authentication mode"
        />

        <AnimatedAccordion expanded={mode === 'signup'}>
          <View className="gap-4 pt-4">
            <View className="gap-1.5">
              <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                Display Name
              </Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Your Name"
                placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                accessibilityLabel="Display Name"
                className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
              />
            </View>

            <View className="gap-1.5">
              <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                Username
              </Text>
              <TextInput
                value={username}
                onChangeText={(text) => setUsername(text.toLowerCase().replace(/\s+/g, ''))}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={24}
                placeholder="your_username"
                placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                accessibilityLabel="Username"
                className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
              />
              {usernameStatus === 'idle' ? (
                <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                  3 to 24 lowercase letters, numbers, or underscores.
                </Text>
              ) : usernameStatus === 'checking' ? (
                <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                  Checking availability...
                </Text>
              ) : usernameStatus === 'available' ? (
                <Text className="text-[13px] font-medium leading-[18px] text-accent-sky">
                  @{normalizeUsername(username)} is available
                </Text>
              ) : usernameError ? (
                <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                  {usernameError}
                </Text>
              ) : null}
            </View>
          </View>
        </AnimatedAccordion>
      </View>

      <View className="gap-1.5">
        <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">Email</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="email@example.com"
          placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
          autoCapitalize="none"
          keyboardType="email-address"
          accessibilityLabel="Email"
          className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
        />
      </View>

      <View className="gap-1.5">
        <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">Password</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Enter password"
          placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
          secureTextEntry
          autoCapitalize="none"
          accessibilityLabel="Password"
          className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
        />
      </View>

      {errorMessage ? (
        <Text className="text-[13px] font-normal leading-[18px] text-status-error">
          {errorMessage}
        </Text>
      ) : null}
      {infoMessage ? (
        <Text className="text-[13px] font-normal leading-[18px] text-accent-sky">{infoMessage}</Text>
      ) : null}

      <Button
        label={
          submitting
            ? mode === 'signin'
              ? 'Signing in...'
              : 'Creating account...'
            : mode === 'signin'
              ? 'Sign In'
              : 'Create Account'
        }
        variant="lime"
        fullWidth
        disabled={submitting || signupBlocked}
        onPress={handleSubmit}
      />

      <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
        Google Sign-In connects once OAuth credentials are added in Supabase Auth.
      </Text>
    </Card>
  );
}

function SignedInProfile({ userId, email }: { userId: string; email: string | undefined }) {
  const { signOut } = useAuth();
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [draftUsername, setDraftUsername] = useState('');
  const [draftDisplayName, setDraftDisplayName] = useState('');
  const [showAddPayout, setShowAddPayout] = useState(false);
  const [payoutProvider, setPayoutProvider] = useState('');
  const [payoutNumber, setPayoutNumber] = useState('');
  const [payoutName, setPayoutName] = useState('');
  const [payoutPublic, setPayoutPublic] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    queryFn: () => fetchMyProfile(userId),
  });

  const updateMutation = useMutation({
    mutationFn: updateMyProfile,
    onSuccess: (updated) => {
      queryClient.setQueryData(['profile', userId], updated);
      setActionError(null);
      setEditing(false);
      setShowAddPayout(false);
      setPayoutProvider('');
      setPayoutNumber('');
      setPayoutName('');
      setPayoutPublic(false);
      triggerNotificationHaptic('success');
    },
    onError: (err: Error) => {
      setActionError(err.message);
      triggerNotificationHaptic('error');
    },
  });

  if (profileQuery.isLoading) {
    return <LoadingSkeleton rows={2} />;
  }

  if (profileQuery.isError || !profileQuery.data) {
    return (
      <ErrorStateCard
        message="Could not load your profile. Check your connection and try again."
        onRetry={() => profileQuery.refetch()}
      />
    );
  }

  const profile = profileQuery.data;

  const startEdit = () => {
    setDraftUsername(profile.username);
    setDraftDisplayName(profile.display_name);
    setActionError(null);
    triggerSelectionHaptic();
    setEditing(true);
  };

  const handleSaveProfile = () => {
    setActionError(null);
    updateMutation.mutate({
      username: draftUsername.trim().toLowerCase(),
      displayName: draftDisplayName.trim(),
    });
  };

  const handleAddBankPayout = () => {
    setActionError(null);
    if (!payoutProvider.trim() || payoutNumber.trim().length < 3 || !payoutName.trim()) {
      setActionError('Enter provider, account number (min 3 chars), and account holder name.');
      triggerNotificationHaptic('error');
      return;
    }
    const existing = profile.payment_info;
    const newMethod: PayoutMethod = {
      id: createUuid(),
      type: 'bank',
      provider: payoutProvider.trim(),
      account_number: payoutNumber.trim(),
      account_name: payoutName.trim(),
      qris_path: null,
      is_default: existing.length === 0,
      is_public: payoutPublic,
    };
    updateMutation.mutate({ paymentInfo: [...existing, newMethod] });
  };

  const handleRemovePayout = (id: string) => {
    setActionError(null);
    const remaining = profile.payment_info.filter((m) => m.id !== id);
    const hasDefault = remaining.some((m) => m.is_default);
    const normalized =
      !hasDefault && remaining.length > 0
        ? remaining.map((m, idx) => (idx === 0 ? { ...m, is_default: true } : m))
        : remaining;
    updateMutation.mutate({ paymentInfo: normalized });
  };

  const handleSetDefault = (id: string) => {
    setActionError(null);
    const next = profile.payment_info.map((m) => ({
      ...m,
      is_default: m.id === id,
    }));
    updateMutation.mutate({ paymentInfo: next });
  };

  return (
    <View className="gap-6">
      <FadeInEntrance delay={0}>
        <Card variant="surface">
          <View className="gap-4">
            <View className="flex-row items-center gap-3.5">
              <InitialAvatar
                initials={getInitials(profile.display_name)}
                size={52}
                selected
                accessibilityLabel={`${profile.display_name} avatar`}
              />
              <View className="flex-1 gap-0.5">
                <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
                  {profile.display_name}
                </Text>
                <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                  @{profile.username}
                </Text>
                {email ? (
                  <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                    {email}
                  </Text>
                ) : null}
              </View>
            </View>

            {!editing ? (
              <View className="flex-row gap-2.5">
                <Button
                  label="Edit Profile"
                  variant="white"
                  size="compact"
                  haptic={false}
                  onPress={startEdit}
                />
                <Button
                  label="Sign Out"
                  variant="forest"
                  size="compact"
                  onPress={() => signOut()}
                />
              </View>
            ) : null}
          </View>

          <AnimatedAccordion expanded={editing}>
            <View className="gap-3 pt-4">
              <View className="gap-1.5">
                <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                  Username
                </Text>
                <TextInput
                  value={draftUsername}
                  onChangeText={setDraftUsername}
                  autoCapitalize="none"
                  placeholder="username"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  accessibilityLabel="Username"
                  className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                />
              </View>
              <View className="gap-1.5">
                <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                  Display Name
                </Text>
                <TextInput
                  value={draftDisplayName}
                  onChangeText={setDraftDisplayName}
                  placeholder="Display Name"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  accessibilityLabel="Display Name"
                  className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                />
              </View>
              <View className="flex-row gap-2.5">
                <View className="flex-1">
                  <Button
                    label={updateMutation.isPending ? 'Saving...' : 'Save Profile'}
                    variant="lime"
                    fullWidth
                    disabled={updateMutation.isPending}
                    onPress={handleSaveProfile}
                  />
                </View>
                <Button
                  label="Cancel"
                  variant="forest"
                  haptic={false}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setEditing(false);
                    setActionError(null);
                  }}
                />
              </View>
            </View>
          </AnimatedAccordion>
        </Card>
      </FadeInEntrance>

      {actionError ? (
        <Text className="text-[13px] font-normal leading-[18px] text-status-error">
          {actionError}
        </Text>
      ) : null}

      <FadeInEntrance delay={80}>
        <View>
          <View className="flex-row items-center justify-between">
            <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
              Saved Payout Info
            </Text>
            {profile.payment_info.length < 5 ? (
              <Button
                label={showAddPayout ? 'Close' : 'Add Bank'}
                variant="sky"
                size="compact"
                haptic={false}
                onPress={() => {
                  triggerSelectionHaptic();
                  setShowAddPayout((prev) => !prev);
                  setActionError(null);
                }}
              />
            ) : null}
          </View>

          <AnimatedAccordion expanded={showAddPayout}>
            <View className="pt-2.5">
              <Card variant="secondary" className="gap-3">
                <View className="gap-1.5">
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                    Provider (Bank or E-Wallet)
                  </Text>
                  <TextInput
                    value={payoutProvider}
                    onChangeText={setPayoutProvider}
                    placeholder="BCA, Jago, GoPay"
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    accessibilityLabel="Payout Provider"
                    className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                </View>
                <View className="gap-1.5">
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                    Account Number
                  </Text>
                  <TextInput
                    value={payoutNumber}
                    onChangeText={setPayoutNumber}
                    placeholder="Enter account number"
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    keyboardType="number-pad"
                    accessibilityLabel="Account Number"
                    className="tabular-nums min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                </View>
                <View className="gap-1.5">
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                    Account Holder Name
                  </Text>
                  <TextInput
                    value={payoutName}
                    onChangeText={setPayoutName}
                    placeholder="Account Holder Name"
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    accessibilityLabel="Account Holder Name"
                    className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                </View>
                <Pressable
                  onPress={() => {
                    triggerSelectionHaptic();
                    setPayoutPublic((prev) => !prev);
                  }}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: payoutPublic }}
                  className="min-h-[44px] flex-row items-center justify-between rounded-input border border-border-subtle bg-canvas px-3.5"
                >
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                    Allow on shared bill links
                  </Text>
                  <StatusPill
                    label={payoutPublic ? 'Public' : 'Private'}
                    tone={payoutPublic ? 'sky' : 'darkSky'}
                  />
                </Pressable>
                <Button
                  label={updateMutation.isPending ? 'Saving...' : 'Save Payout Method'}
                  variant="white"
                  fullWidth
                  disabled={updateMutation.isPending}
                  onPress={handleAddBankPayout}
                />
              </Card>
            </View>
          </AnimatedAccordion>

          <View className="gap-2.5 pt-2.5">
            {profile.payment_info.length === 0 ? (
              <Card variant="surface">
                <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                  No bank account or e-wallet saved yet. Payout methods stay private by default.
                </Text>
              </Card>
            ) : (
              profile.payment_info.map((method) => (
                <Card key={method.id} variant="surface" className="gap-2.5">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="text-[15px] font-medium leading-[22px] text-ink-primary">
                      {method.provider ?? 'QRIS'}
                    </Text>
                    <View className="flex-row gap-1.5">
                      {method.is_default ? <StatusPill label="Default" tone="sky" /> : null}
                      <StatusPill
                        label={method.is_public ? 'Public' : 'Private'}
                        tone="darkSky"
                      />
                    </View>
                  </View>
                  {method.account_number ? (
                    <Text className="tabular-nums text-[15px] font-medium leading-[22px] text-ink-primary">
                      {method.account_number}
                    </Text>
                  ) : null}
                  {method.account_name ? (
                    <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                      {method.account_name}
                    </Text>
                  ) : null}
                  <View className="flex-row gap-2">
                    {!method.is_default ? (
                      <Button
                        label="Set Default"
                        variant="white"
                        size="compact"
                        disabled={updateMutation.isPending}
                        onPress={() => handleSetDefault(method.id)}
                      />
                    ) : null}
                    <Button
                      label="Remove"
                      variant="forest"
                      size="compact"
                      disabled={updateMutation.isPending}
                      onPress={() => handleRemovePayout(method.id)}
                    />
                  </View>
                </Card>
              ))
            )}
          </View>
        </View>
      </FadeInEntrance>
    </View>
  );
}

export default function ProfileScreen() {
  const { user, isLoading, isConfigured } = useAuth();
  const version = Constants.expoConfig?.version ?? '0.1.0';
  const bundleId = Constants.expoConfig?.ios?.bundleIdentifier ?? 'com.saveyourupiah.app';

  return (
    <ScreenContainer>
      <View className="gap-6">
        <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
          Profile
        </Text>

        {!isConfigured ? (
          <Card variant="surface" className="gap-2.5">
            <StatusPill label="Offline Config" tone="darkSky" />
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              Supabase environment variables are not configured in this build.
            </Text>
          </Card>
        ) : isLoading ? (
          <LoadingSkeleton rows={2} />
        ) : user ? (
          <SignedInProfile userId={user.id} email={user.email} />
        ) : (
          <>
            <FadeInEntrance delay={0}>
              <Card variant="secondary" className="flex-row items-start gap-3.5">
                <InitialAvatar initials="GU" size={52} accessibilityLabel="Guest User avatar" />
                <View className="flex-1 gap-1">
                  <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
                    Guest Session
                  </Text>
                  <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                    Quick split bills work without an account. Sign in to sync goals, friends, and
                    payout details.
                  </Text>
                </View>
              </Card>
            </FadeInEntrance>
            <FadeInEntrance delay={80}>
              <AuthFormCard />
            </FadeInEntrance>
          </>
        )}

        <View className="gap-2.5">
          <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
            App Info
          </Text>
          <Card variant="secondary" className="gap-2.5">
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                App Name
              </Text>
              <Text className="text-[15px] font-medium leading-[22px] text-ink-primary">
                saveyourupiah
              </Text>
            </View>
            <View className="h-[1px] bg-border-subtle" />
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                Version
              </Text>
              <Text className="tabular-nums text-[15px] font-medium leading-[22px] text-ink-primary">
                v{version}
              </Text>
            </View>
            <View className="h-[1px] bg-border-subtle" />
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                Bundle ID
              </Text>
              <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                {bundleId}
              </Text>
            </View>
          </Card>
        </View>
      </View>
    </ScreenContainer>
  );
}
