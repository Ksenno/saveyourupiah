import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/hooks/useAuth';
import {
  createSharedGoal,
  SharedGoalError,
  sharedGoalKeys,
  type CreateSharedGoalInput,
} from '@/lib/api/sharedGoals';
import { DARK_FOREST_COLORS } from '@/theme/tokens';
import { formatRupiah } from '@/utils/currency';

function isValidIsoDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

const createGoalFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Enter a goal title with at least 3 characters.')
      .max(120, 'Goal title must be 120 characters or fewer.'),
    targetAmount: z
      .string()
      .trim()
      .refine((value) => /^\d+$/.test(value) && BigInt(value) > 0n, {
        message: 'Enter a positive target amount in Rupiah using digits only.',
      }),
    mode: z.enum(['treasurer', 'self_managed']),
    deadline: z
      .string()
      .trim()
      .refine((value) => value === '' || isValidIsoDateOnly(value), {
        message: 'Use YYYY-MM-DD format (for example, 2027-03-01).',
      }),
    personalTarget: z
      .string()
      .trim()
      .refine((value) => value === '' || (/^\d+$/.test(value) && BigInt(value) > 0n), {
        message: 'Personal target must be a positive whole Rupiah amount.',
      }),
    payoutType: z.enum(['bank', 'ewallet']),
    payoutProvider: z.string().trim().max(60, 'Provider must be 60 characters or fewer.'),
    payoutAccountNumber: z
      .string()
      .trim()
      .max(60, 'Account number must be 60 characters or fewer.'),
    payoutAccountName: z
      .string()
      .trim()
      .max(100, 'Account name must be 100 characters or fewer.'),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'treasurer') {
      if (!data.payoutProvider) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['payoutProvider'],
          message: 'Enter a bank or e-wallet provider (for example, BCA or GoPay).',
        });
      }
      if (!data.payoutAccountNumber) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['payoutAccountNumber'],
          message: 'Enter the treasurer account or phone number.',
        });
      }
      if (!data.payoutAccountName) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['payoutAccountName'],
          message: 'Enter the account holder name.',
        });
      }
    }
  });

type CreateGoalFormValues = z.infer<typeof createGoalFormSchema>;

export default function CreateGoalScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateGoalFormValues>({
    resolver: zodResolver(createGoalFormSchema),
    defaultValues: {
      title: '',
      targetAmount: '',
      mode: 'treasurer',
      deadline: '',
      personalTarget: '',
      payoutType: 'bank',
      payoutProvider: '',
      payoutAccountNumber: '',
      payoutAccountName: '',
    },
  });

  const watchedMode = useWatch({ control, name: 'mode' }) ?? 'treasurer';
  const watchedAmount = useWatch({ control, name: 'targetAmount' }) ?? '';
  const watchedPersonalTarget = useWatch({ control, name: 'personalTarget' }) ?? '';

  const targetPreview = /^\d+$/.test(watchedAmount.trim()) ? Number(watchedAmount.trim()) : null;
  const personalPreview = /^\d+$/.test(watchedPersonalTarget.trim())
    ? Number(watchedPersonalTarget.trim())
    : null;

  const createMutation = useMutation({
    mutationFn: (payload: CreateSharedGoalInput) => createSharedGoal(payload),
    onSuccess: async (created) => {
      setSubmitError(null);
      await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.all });
      router.replace(`/goals/${created.goal_id}`);
    },
    onError: (err) => {
      const message =
        err instanceof SharedGoalError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Could not create shared goal. Please try again.';
      setSubmitError(message);
    },
  });

  const onSubmit = (values: CreateGoalFormValues) => {
    setSubmitError(null);

    const payload: CreateSharedGoalInput = {
      title: values.title.trim(),
      targetAmount: values.targetAmount.trim(),
      mode: values.mode,
      deadline: values.deadline.trim() ? `${values.deadline.trim()}T23:59:59.000Z` : null,
      ...(values.personalTarget.trim() ? { personalTarget: values.personalTarget.trim() } : {}),
    };

    if (values.mode === 'treasurer') {
      payload.paymentDestination = {
        type: values.payoutType,
        provider: values.payoutProvider.trim(),
        account_number: values.payoutAccountNumber.trim(),
        account_name: values.payoutAccountName.trim(),
      };
    }

    createMutation.mutate(payload);
  };

  if (authLoading) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <LoadingSkeleton rows={3} />
      </ScreenContainer>
    );
  }

  if (!user) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <View className="gap-6">
          <View className="gap-1">
            <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
              New Shared Goal
            </Text>
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              Sign in to create and sync a shared goal
            </Text>
          </View>
          <EmptyStateCard
            title="Account required"
            description="Sign in on the Profile tab before creating a shared goal so your circle can join and sync progress."
            primaryActionLabel="Sign In on Profile"
            primaryVariant="lime"
            onPrimaryAction={() => router.push('/(tabs)/profile')}
          />
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            New Shared Goal
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Start a Treasurer pot or a Self-Managed group saving goal
          </Text>
        </View>

        <Card variant="surface" className="gap-5">
          <View className="gap-2">
            <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
              Goal Title
            </Text>
            <Controller
              control={control}
              name="title"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Bali Trip 2026"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  accessibilityLabel="Goal Title"
                  className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                />
              )}
            />
            {errors.title ? (
              <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                {errors.title.message}
              </Text>
            ) : null}
          </View>

          <View className="gap-2">
            <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
              Target Amount (Rp)
            </Text>
            <Controller
              control={control}
              name="targetAmount"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={(text) => onChange(text.replace(/[^\d]/g, ''))}
                  onBlur={onBlur}
                  placeholder="6000000"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  keyboardType="number-pad"
                  accessibilityLabel="Target Amount in Rupiah"
                  className="tabular-nums min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                />
              )}
            />
            {targetPreview !== null && targetPreview > 0 ? (
              <Text className="tabular-nums text-[13px] font-normal leading-[18px] text-ink-secondary">
                Preview: {formatRupiah(targetPreview)}
              </Text>
            ) : null}
            {errors.targetAmount ? (
              <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                {errors.targetAmount.message}
              </Text>
            ) : null}
          </View>

          <View className="gap-2">
            <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
              Saving Mode
            </Text>
            <Controller
              control={control}
              name="mode"
              render={({ field: { onChange, value } }) => (
                <View
                  className="flex-row rounded-input bg-canvas p-1"
                  accessibilityRole="tablist"
                  accessibilityLabel="Saving mode"
                >
                  {(
                    [
                      { key: 'treasurer', label: 'Treasurer' },
                      { key: 'self_managed', label: 'Self-Managed' },
                    ] as const
                  ).map((option) => {
                    const selected = value === option.key;
                    return (
                      <Pressable
                        key={option.key}
                        onPress={() => onChange(option.key)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                        className={`min-h-[44px] flex-1 items-center justify-center rounded-[8px] px-3 ${
                          selected ? 'bg-accent-sky' : ''
                        }`}
                      >
                        <Text
                          className={`text-[13px] font-semibold leading-[18px] ${
                            selected ? 'text-ink-on-sky' : 'text-ink-secondary'
                          }`}
                        >
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            />
            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
              {watchedMode === 'treasurer'
                ? 'You become the sole treasurer. Members upload transfer proofs for you to confirm.'
                : 'Each member saves in their own account and logs deposits with weekly streaks.'}
            </Text>
          </View>

          <View className="gap-2">
            <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
              Target Deadline (Optional)
            </Text>
            <Controller
              control={control}
              name="deadline"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  autoCapitalize="none"
                  accessibilityLabel="Target deadline in YYYY-MM-DD format"
                  className="tabular-nums min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                />
              )}
            />
            {errors.deadline ? (
              <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                {errors.deadline.message}
              </Text>
            ) : null}
          </View>

          <View className="gap-2">
            <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
              Your Personal Target in Rp (Optional)
            </Text>
            <Controller
              control={control}
              name="personalTarget"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={(text) => onChange(text.replace(/[^\d]/g, ''))}
                  onBlur={onBlur}
                  placeholder="1500000"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  keyboardType="number-pad"
                  accessibilityLabel="Personal Target in Rupiah"
                  className="tabular-nums min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                />
              )}
            />
            {personalPreview !== null && personalPreview > 0 ? (
              <Text className="tabular-nums text-[13px] font-normal leading-[18px] text-ink-secondary">
                Preview: {formatRupiah(personalPreview)}
              </Text>
            ) : null}
            {errors.personalTarget ? (
              <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                {errors.personalTarget.message}
              </Text>
            ) : null}
          </View>
        </Card>

        {watchedMode === 'treasurer' ? (
          <Card variant="surface" className="gap-5">
            <View className="gap-1.5">
              <StatusPill label="Treasurer Payout Destination" tone="sky" />
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                Visible only to active goal members so they know where to transfer externally.
              </Text>
            </View>

            <View className="gap-2">
              <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                Account Type
              </Text>
              <Controller
                control={control}
                name="payoutType"
                render={({ field: { onChange, value } }) => (
                  <View
                    className="flex-row rounded-input bg-canvas p-1"
                    accessibilityRole="tablist"
                    accessibilityLabel="Payout account type"
                  >
                    {(
                      [
                        { key: 'bank', label: 'Bank Account' },
                        { key: 'ewallet', label: 'E-Wallet' },
                      ] as const
                    ).map((option) => {
                      const selected = value === option.key;
                      return (
                        <Pressable
                          key={option.key}
                          onPress={() => onChange(option.key)}
                          accessibilityRole="tab"
                          accessibilityState={{ selected }}
                          className={`min-h-[44px] flex-1 items-center justify-center rounded-[8px] px-3 ${
                            selected ? 'bg-accent-sky' : ''
                          }`}
                        >
                          <Text
                            className={`text-[13px] font-semibold leading-[18px] ${
                              selected ? 'text-ink-on-sky' : 'text-ink-secondary'
                            }`}
                          >
                            {option.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              />
            </View>

            <View className="gap-2">
              <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                Provider
              </Text>
              <Controller
                control={control}
                name="payoutProvider"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="BCA, Bank Jago, GoPay, OVO"
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    accessibilityLabel="Payout provider"
                    className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                )}
              />
              {errors.payoutProvider ? (
                <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                  {errors.payoutProvider.message}
                </Text>
              ) : null}
            </View>

            <View className="gap-2">
              <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                Account / Phone Number
              </Text>
              <Controller
                control={control}
                name="payoutAccountNumber"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="1029448190"
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    accessibilityLabel="Payout account number"
                    className="tabular-nums min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                )}
              />
              {errors.payoutAccountNumber ? (
                <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                  {errors.payoutAccountNumber.message}
                </Text>
              ) : null}
            </View>

            <View className="gap-2">
              <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                Account Holder Name
              </Text>
              <Controller
                control={control}
                name="payoutAccountName"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="Ardi Pratama"
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    accessibilityLabel="Payout account holder name"
                    className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                )}
              />
              {errors.payoutAccountName ? (
                <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                  {errors.payoutAccountName.message}
                </Text>
              ) : null}
            </View>
          </Card>
        ) : null}

        {submitError ? (
          <Text className="text-[13px] font-normal leading-[18px] text-status-error">
            {submitError}
          </Text>
        ) : null}

        <Button
          label={createMutation.isPending ? 'Creating Goal...' : 'Create Shared Goal'}
          variant="lime"
          fullWidth
          disabled={createMutation.isPending}
          onPress={handleSubmit(onSubmit)}
        />

        <Card variant="secondary" className="gap-1.5">
          <Text className="text-[12px] font-semibold leading-[16px] text-ink-primary">
            Non-Custodial Notice
          </Text>
          <Text className="text-[12px] font-normal leading-[18px] text-ink-secondary">
            saveyourupiah tracks progress only and never holds funds. Transfers happen directly
            between members outside the app.
          </Text>
        </Card>
      </View>
    </ScreenContainer>
  );
}
