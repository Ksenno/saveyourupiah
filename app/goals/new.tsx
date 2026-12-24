import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusPill } from '@/components/ui/StatusPill';
import { DARK_FOREST_COLORS } from '@/theme/tokens';
import { formatRupiah } from '@/utils/currency';

const goalDraftSchema = z.object({
  title: z.string().trim().min(3, 'Enter a goal title with at least 3 characters.'),
  targetAmount: z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value) && Number(value) >= 10000, {
      message: 'Enter a target amount of at least Rp 10.000 using digits only.',
    }),
  mode: z.enum(['treasurer', 'self_managed']),
});

type GoalDraftForm = z.infer<typeof goalDraftSchema>;

export default function CreateGoalScreen() {
  const [validatedDraft, setValidatedDraft] = useState<GoalDraftForm | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<GoalDraftForm>({
    resolver: zodResolver(goalDraftSchema),
    defaultValues: {
      title: '',
      targetAmount: '',
      mode: 'treasurer',
    },
  });

  const watchedAmount = useWatch({ control, name: 'targetAmount' }) ?? '';
  const numericPreview = /^\d+$/.test(watchedAmount.trim()) ? Number(watchedAmount.trim()) : null;

  // TODO: persist validated draft to Supabase shared_goals table once connected.
  const onSubmit = (data: GoalDraftForm) => {
    setValidatedDraft(data);
  };

  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            New Shared Goal
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Validate a draft goal before cloud sync is connected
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
                  placeholder="Enter goal name"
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
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="0"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  keyboardType="number-pad"
                  accessibilityLabel="Target Amount in Rupiah"
                  className="tabular-nums min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                />
              )}
            />
            {numericPreview !== null ? (
              <Text className="tabular-nums text-[13px] font-normal leading-[18px] text-ink-secondary">
                Preview: {formatRupiah(numericPreview)}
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
          </View>

          <Button
            label="Validate Goal Draft"
            variant="lime"
            fullWidth
            onPress={handleSubmit(onSubmit)}
          />
        </Card>

        {validatedDraft ? (
          <Card variant="secondary" className="gap-2.5">
            <StatusPill
              label={validatedDraft.mode === 'treasurer' ? 'Treasurer Mode' : 'Self-Managed'}
              tone="sky"
            />
            <Text className="text-[15px] font-semibold leading-[22px] text-ink-primary">
              {validatedDraft.title}
            </Text>
            <Text className="tabular-nums text-[15px] font-medium leading-[22px] text-ink-primary">
              {formatRupiah(Number(validatedDraft.targetAmount))}
            </Text>
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              Draft validated locally. Saving to cloud activates once Supabase is connected.
            </Text>
          </Card>
        ) : null}
      </View>
    </ScreenContainer>
  );
}
