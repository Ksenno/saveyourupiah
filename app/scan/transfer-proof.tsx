import React, { useMemo, useState } from 'react';
import { Image, Pressable, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Camera, Check, Image as ImageIcon, Trash2, Upload } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CurrencyText } from '@/components/ui/CurrencyText';
import { FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard, ErrorStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/hooks/useAuth';
import {
  compressAndUploadTransferProof,
  createContributionUuid,
  createGoalContribution,
  listMySharedGoals,
  SharedGoalError,
  sharedGoalKeys,
} from '@/lib/api/sharedGoals';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { formatRupiah, formatRupiahInput, parseRupiahInput } from '@/utils/currency';
import { triggerNotificationHaptic, triggerSelectionHaptic } from '@/utils/haptics';

export default function ScanTransferProofScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading } = useAuth();
  const params = useLocalSearchParams<{ goalId?: string | string[] }>();
  const rawGoalId = Array.isArray(params.goalId) ? params.goalId[0] : params.goalId;
  const paramGoalId = rawGoalId?.trim() ?? '';

  const [selectedGoalId, setSelectedGoalId] = useState<string>(paramGoalId);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [stepStatus, setStepStatus] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const goalsQuery = useQuery({
    queryKey: sharedGoalKeys.all,
    queryFn: listMySharedGoals,
    enabled: Boolean(user && !paramGoalId),
  });

  const treasurerGoals = useMemo(
    () => (goalsQuery.data ?? []).filter((g) => g.mode === 'treasurer'),
    [goalsQuery.data]
  );

  const activeGoalId = paramGoalId || selectedGoalId;
  const amountPreview = /^\d+$/.test(amountInput.trim()) ? Number(amountInput.trim()) : null;

  const uploadMutation = useMutation({
    mutationFn: async ({
      goalId,
      userId,
      uri,
      amount,
      note,
    }: {
      goalId: string;
      userId: string;
      uri: string;
      amount: string;
      note: string | null;
    }) => {
      const contributionId = createContributionUuid();
      setStepStatus('Compressing and uploading transfer proof...');
      const uploaded = await compressAndUploadTransferProof({
        goalId,
        userId,
        contributionId,
        imageUri: uri,
      });

      setStepStatus('Recording pending contribution...');
      await createGoalContribution({
        goalId,
        amount,
        proofImagePath: uploaded.path,
        note,
        contributionId,
      });

      return goalId;
    },
    onSuccess: async (goalId) => {
      triggerNotificationHaptic('success');
      setStepStatus(null);
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.detail(goalId) });
      await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.all });
      router.replace(`/goals/${goalId}`);
    },
    onError: (err) => {
      triggerNotificationHaptic('error');
      setStepStatus(null);
      const message =
        err instanceof SharedGoalError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Could not upload transfer proof. Please try again.';
      setFormError(message);
    },
  });

  const handlePickImage = async (source: 'camera' | 'library') => {
    setFormError(null);

    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setFormError('Camera permission is required to capture a transfer proof.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      const uri = result.canceled ? null : (result.assets[0]?.uri ?? null);
      if (uri) {
        triggerSelectionHaptic();
        setImageUri(uri);
      }
      return;
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setFormError('Photo library permission is required to choose a transfer proof.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
    });
    const uri = result.canceled ? null : (result.assets[0]?.uri ?? null);
    if (uri) {
      triggerSelectionHaptic();
      setImageUri(uri);
    }
  };

  const handleSubmit = () => {
    if (!user) {
      triggerNotificationHaptic('error');
      setFormError('Sign in on the Profile tab before uploading transfer proofs.');
      return;
    }
    if (!activeGoalId) {
      triggerNotificationHaptic('error');
      setFormError('Select a Treasurer shared goal first.');
      return;
    }
    if (!imageUri) {
      triggerNotificationHaptic('error');
      setFormError('Select or capture a transfer proof image.');
      return;
    }
    const cleanedAmount = amountInput.trim();
    if (!/^\d+$/.test(cleanedAmount) || BigInt(cleanedAmount) <= 0n) {
      triggerNotificationHaptic('error');
      setFormError('Enter a positive transfer amount in Rupiah using digits only.');
      return;
    }
    const trimmedNote = noteInput.trim();
    if (trimmedNote.length > 280) {
      triggerNotificationHaptic('error');
      setFormError('Note must be 280 characters or fewer.');
      return;
    }

    setFormError(null);
    uploadMutation.mutate({
      goalId: activeGoalId,
      userId: user.id,
      uri: imageUri,
      amount: cleanedAmount,
      note: trimmedNote || null,
    });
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
              Transfer Proof
            </Text>
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              Attach bank or e-wallet receipts to a Treasurer goal
            </Text>
          </View>
          <EmptyStateCard
            title="Sign in required"
            description="Sign in on the Profile tab to upload a private transfer proof for your Treasurer goal."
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
            Transfer Proof
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Attach a bank or e-wallet transfer receipt for treasurer confirmation
          </Text>
        </View>

        {!paramGoalId ? (
          <View className="gap-3">
            <Text className="font-display text-[16px] leading-[22px] text-ink-primary">
              Select Treasurer Goal
            </Text>

            {goalsQuery.isLoading ? (
              <LoadingSkeleton rows={2} />
            ) : goalsQuery.isError ? (
              <ErrorStateCard
                message="Could not load your active Treasurer goals."
                onRetry={() => void goalsQuery.refetch()}
              />
            ) : treasurerGoals.length === 0 ? (
              <EmptyStateCard
                title="No active Treasurer goals"
                description="Create or join a Treasurer shared goal first before uploading a transfer proof."
                primaryActionLabel="Create Shared Goal"
                primaryVariant="lime"
                onPrimaryAction={() => router.push('/goals/new')}
              />
            ) : (
              <View className="gap-2.5">
                {treasurerGoals.map((goal) => {
                  const isSelected = activeGoalId === goal.id;
                  return (
                    <Pressable
                      key={goal.id}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setSelectedGoalId(goal.id);
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: isSelected }}
                      className={`rounded-card border p-4 ${
                        isSelected
                          ? 'border-accent-lime bg-surface'
                          : 'border-border-subtle bg-surface-secondary'
                      }`}
                    >
                      <View className="flex-row items-center justify-between gap-3">
                        <View className="flex-1 gap-1">
                          <Text className="text-[15px] font-medium leading-[20px] text-ink-primary">
                            {goal.title}
                          </Text>
                          <View className="flex-row items-center gap-1">
                            <CurrencyText amount={goal.confirmed_total} size="meta" tone="muted" />
                            <Text className="text-[12px] text-ink-secondary">/</Text>
                            <CurrencyText amount={goal.target_amount} size="meta" tone="muted" />
                          </View>
                        </View>
                        {isSelected ? (
                          <View className="h-7 w-7 items-center justify-center rounded-pill bg-accent-lime">
                            <Check
                              size={16}
                              color={DARK_FOREST_COLORS.text.onLime}
                              strokeWidth={ICON_STROKE_WIDTH}
                            />
                          </View>
                        ) : (
                          <StatusPill label="Select" tone="darkSky" />
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        ) : null}

        {paramGoalId || treasurerGoals.length > 0 ? (
          <>
            <FadeInEntrance delay={0}>
              <Card variant="surface" className="gap-4">
                <View className="gap-1">
                  <Text className="font-display text-[16px] leading-[22px] text-ink-primary">
                    Proof Image
                  </Text>
                  <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                    Stored privately. Only you and the goal treasurer can view this receipt.
                  </Text>
                </View>

                {imageUri ? (
                  <View className="gap-3">
                    <View className="overflow-hidden rounded-card border border-border-subtle bg-canvas">
                      <Image
                        source={{ uri: imageUri }}
                        accessibilityLabel="Selected transfer proof preview"
                        style={{ width: '100%', height: 240 }}
                        resizeMode="contain"
                      />
                    </View>
                    <View className="flex-row gap-2">
                      <Button
                        label="Replace"
                        variant="forest"
                        size="compact"
                        onPress={() => void handlePickImage('library')}
                      />
                      <Button
                        label="Remove"
                        variant="forest"
                        size="compact"
                        icon={
                          <Trash2
                            size={15}
                            color={DARK_FOREST_COLORS.text.primary}
                            strokeWidth={ICON_STROKE_WIDTH}
                          />
                        }
                        onPress={() => setImageUri(null)}
                      />
                    </View>
                  </View>
                ) : (
                  <View className="flex-row gap-2.5">
                    <View className="flex-1">
                      <Button
                        label="Camera"
                        variant="white"
                        fullWidth
                        icon={
                          <Camera
                            size={16}
                            color={DARK_FOREST_COLORS.text.onWhite}
                            strokeWidth={ICON_STROKE_WIDTH}
                          />
                        }
                        onPress={() => void handlePickImage('camera')}
                      />
                    </View>
                    <View className="flex-1">
                      <Button
                        label="Gallery"
                        variant="forest"
                        fullWidth
                        icon={
                          <ImageIcon
                            size={16}
                            color={DARK_FOREST_COLORS.text.primary}
                            strokeWidth={ICON_STROKE_WIDTH}
                          />
                        }
                        onPress={() => void handlePickImage('library')}
                      />
                    </View>
                  </View>
                )}
              </Card>
            </FadeInEntrance>

            <FadeInEntrance delay={60}>
              <Card variant="surface" className="gap-4">
                <View className="gap-2">
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                    Transfer Amount (Rp)
                  </Text>
                  <TextInput
                    value={formatRupiahInput(amountInput)}
                    onChangeText={(text) => setAmountInput(parseRupiahInput(text))}
                    placeholder="500.000"
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    keyboardType="number-pad"
                    accessibilityLabel="Transfer amount in Rupiah"
                    className="tabular-nums min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                  {amountPreview !== null && amountPreview > 0 ? (
                    <Text className="tabular-nums text-[12px] font-normal leading-[16px] text-ink-secondary">
                      Preview: {formatRupiah(amountPreview)}
                    </Text>
                  ) : null}
                </View>

                <View className="gap-2">
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                    Note (Optional)
                  </Text>
                  <TextInput
                    value={noteInput}
                    onChangeText={setNoteInput}
                    placeholder="For example: March installment via BCA"
                    placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                    accessibilityLabel="Optional transfer note"
                    className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                  />
                </View>
              </Card>
            </FadeInEntrance>

            {stepStatus ? (
              <Text className="text-[13px] font-normal leading-[18px] text-accent-sky">
                {stepStatus}
              </Text>
            ) : null}
            {formError ? (
              <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                {formError}
              </Text>
            ) : null}

            <Button
              label={uploadMutation.isPending ? 'Submitting Proof...' : 'Submit Transfer Proof'}
              variant="lime"
              fullWidth
              disabled={uploadMutation.isPending}
              icon={
                <Upload
                  size={18}
                  color={DARK_FOREST_COLORS.text.onLime}
                  strokeWidth={ICON_STROKE_WIDTH}
                />
              }
              onPress={handleSubmit}
            />

            <Card variant="secondary" className="gap-1.5">
              <Text className="text-[12px] font-semibold leading-[16px] text-ink-primary">
                Non-Custodial Notice
              </Text>
              <Text className="text-[12px] font-normal leading-[18px] text-ink-secondary">
                Your contribution starts as Pending until the goal treasurer confirms the transfer.
                saveyourupiah never holds or moves funds.
              </Text>
            </Card>
          </>
        ) : null}
      </View>
    </ScreenContainer>
  );
}
