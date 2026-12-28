import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, Share, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Check,
  Copy,
  Eye,
  KeyRound,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CurrencyText } from '@/components/ui/CurrencyText';
import { InitialAvatar } from '@/components/ui/InitialAvatar';
import {
  AnimatedAccordion,
  AnimatedProgressBar,
  ConfirmStamp,
  FlatCelebrationBurst,
} from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import {
  SlidingSegmentedControl,
  type SegmentedOption,
} from '@/components/ui/SlidingSegmentedControl';
import { EmptyStateCard, ErrorStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/hooks/useAuth';
import { useGoalRealtime } from '@/hooks/useGoalRealtime';
import {
  calculateGoalProgressPercent,
  createGoalContribution,
  createTransferProofSignedUrl,
  deleteSharedGoal,
  formatStreakLabel,
  getGoalInviteCode,
  getGoalSummary,
  reviewGoalContribution,
  rotateGoalInviteCode,
  SharedGoalError,
  sharedGoalKeys,
  type GoalContributionItem,
  type GoalMemberSummary,
} from '@/lib/api/sharedGoals';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { formatRupiahInput, parseRupiahInput } from '@/utils/currency';
import { triggerNotificationHaptic, triggerSelectionHaptic } from '@/utils/haptics';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  const first = parts[0] ?? '';
  const second = parts[1] ?? '';
  if (second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  }
  return first.slice(0, 2).toUpperCase();
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function formatDateLabel(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimeLabel(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function copyOrShareText(text: string, title: string): Promise<'copied' | 'shared' | 'failed'> {
  if (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      // Fall through to native Share fallback
    }
  }

  try {
    await Share.share({ message: text, title });
    return 'shared';
  } catch {
    return 'failed';
  }
}

function statusPillProps(status: GoalContributionItem['status']): {
  label: string;
  tone: 'sky' | 'darkSky' | 'error';
} {
  switch (status) {
    case 'confirmed':
      return { label: 'Confirmed', tone: 'sky' };
    case 'rejected':
      return { label: 'Rejected', tone: 'error' };
    default:
      return { label: 'Pending', tone: 'darkSky' };
  }
}

type GoalSectionTab = 'transfer' | 'members' | 'manage';
type HistoryStatusFilter = 'all' | 'pending' | 'confirmed' | 'rejected';

function roleLabel(role: GoalMemberSummary['role'], isAdmin: boolean): string {
  if (role === 'treasurer') return 'Treasurer';
  if (role === 'admin' || isAdmin) return 'Admin';
  return 'Member';
}

export default function GoalDetailScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading } = useAuth();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const goalId = rawId?.trim() ?? '';

  useGoalRealtime(goalId || undefined, Boolean(user && goalId));

  const summaryQuery = useQuery({
    queryKey: sharedGoalKeys.detail(goalId),
    queryFn: () => getGoalSummary(goalId),
    enabled: Boolean(user && goalId),
  });

  // Goal Detail tab & filter state (single top segmented control, no stacked navbars)
  const [activeTab, setActiveTab] = useState<GoalSectionTab>('transfer');
  const [historyFilter, setHistoryFilter] = useState<HistoryStatusFilter>('all');

  // Payout copy feedback
  const [payoutCopied, setPayoutCopied] = useState(false);

  // Proof viewer modal state
  const [proofModalUrl, setProofModalUrl] = useState<string | null>(null);
  const [proofLoadingId, setProofLoadingId] = useState<string | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  // Treasurer review queue state
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [showConfirmStamp, setShowConfirmStamp] = useState(false);
  const [confirmStampKey, setConfirmStampKey] = useState(0);
  const confirmStampTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // One-shot 100% completion celebration state
  const [celebrationKey, setCelebrationKey] = useState(0);
  const celebratedGoalIdRef = useRef<string | null>(null);

  // Self-managed log deposit state
  const [depositAmount, setDepositAmount] = useState('');
  const [depositNote, setDepositNote] = useState('');
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositSuccess, setDepositSuccess] = useState<string | null>(null);

  // Admin invite state
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [inviteExpanded, setInviteExpanded] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Admin delete goal state
  const [deleteConfirmExpanded, setDeleteConfirmExpanded] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (confirmStampTimerRef.current) {
        clearTimeout(confirmStampTimerRef.current);
      }
    };
  }, []);

  const loadedGoalId = summaryQuery.data?.goal.id ?? null;
  const loadedProgressPercent = summaryQuery.data?.goal.progress_percent ?? 0;

  useEffect(() => {
    if (!loadedGoalId || loadedProgressPercent < 100) {
      return;
    }
    if (celebratedGoalIdRef.current === loadedGoalId) {
      return;
    }
    celebratedGoalIdRef.current = loadedGoalId;
    triggerNotificationHaptic('success');
    setCelebrationKey((prev) => prev + 1);
  }, [loadedGoalId, loadedProgressPercent]);

  const reviewMutation = useMutation({
    mutationFn: ({
      contributionId,
      decision,
      reason,
    }: {
      contributionId: string;
      decision: 'confirm' | 'reject';
      reason?: string;
    }) =>
      reviewGoalContribution({
        contributionId,
        decision,
        rejectionReason: decision === 'reject' ? (reason ?? null) : null,
      }),
    onSuccess: async (_res, variables) => {
      setReviewError(null);
      setRejectingId(null);
      setRejectionReason('');
      if (variables.decision === 'confirm') {
        triggerNotificationHaptic('success');
        if (confirmStampTimerRef.current) {
          clearTimeout(confirmStampTimerRef.current);
        }
        setConfirmStampKey((prev) => prev + 1);
        setShowConfirmStamp(true);
        confirmStampTimerRef.current = setTimeout(() => {
          setShowConfirmStamp(false);
          confirmStampTimerRef.current = null;
        }, 1600);
      } else {
        triggerNotificationHaptic('warning');
        if (confirmStampTimerRef.current) {
          clearTimeout(confirmStampTimerRef.current);
          confirmStampTimerRef.current = null;
        }
        setShowConfirmStamp(false);
      }
      setReviewFeedback(
        variables.decision === 'confirm'
          ? 'Contribution confirmed.'
          : 'Contribution rejected.'
      );
      await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.detail(goalId) });
      await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.all });
    },
    onError: async (err) => {
      triggerNotificationHaptic('error');
      setReviewFeedback(null);
      if (err instanceof SharedGoalError && err.code === 'CONTRIBUTION_ALREADY_REVIEWED') {
        setReviewError('This contribution was already reviewed. Refreshing latest status.');
        setRejectingId(null);
        setRejectionReason('');
        await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.detail(goalId) });
        await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.all });
        return;
      }
      setReviewError(
        err instanceof Error ? err.message : 'Could not submit review. Please try again.'
      );
    },
  });

  const depositMutation = useMutation({
    mutationFn: ({ amount, note }: { amount: string; note: string | null }) =>
      createGoalContribution({
        goalId,
        amount,
        note,
      }),
    onSuccess: async () => {
      triggerNotificationHaptic('success');
      setDepositError(null);
      setDepositAmount('');
      setDepositNote('');
      setDepositSuccess('Deposit logged and confirmed.');
      await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.detail(goalId) });
      await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.all });
    },
    onError: (err) => {
      triggerNotificationHaptic('error');
      setDepositSuccess(null);
      setDepositError(
        err instanceof Error ? err.message : 'Could not log deposit. Please try again.'
      );
    },
  });

  const revealInviteMutation = useMutation({
    mutationFn: () => getGoalInviteCode(goalId),
    onSuccess: (res) => {
      triggerSelectionHaptic();
      setInviteError(null);
      setInviteNotice(null);
      setInviteCode(res.invite_code);
      setInviteExpanded(true);
    },
    onError: (err) => {
      triggerNotificationHaptic('error');
      setInviteError(err instanceof Error ? err.message : 'Could not retrieve invite code.');
    },
  });

  const rotateInviteMutation = useMutation({
    mutationFn: () => rotateGoalInviteCode(goalId),
    onSuccess: (res) => {
      triggerNotificationHaptic('success');
      setInviteError(null);
      setInviteCode(res.invite_code);
      setInviteExpanded(true);
      setInviteNotice('Invite code rotated. Previous code is now revoked.');
    },
    onError: (err) => {
      triggerNotificationHaptic('error');
      setInviteError(err instanceof Error ? err.message : 'Could not rotate invite code.');
    },
  });

  const deleteGoalMutation = useMutation({
    mutationFn: () => deleteSharedGoal(goalId),
    onSuccess: async () => {
      triggerNotificationHaptic('warning');
      setDeleteError(null);
      queryClient.removeQueries({ queryKey: sharedGoalKeys.detail(goalId) });
      await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.all });
      router.replace('/(tabs)/goals');
    },
    onError: (err) => {
      triggerNotificationHaptic('error');
      setDeleteError(
        err instanceof Error ? err.message : 'Could not delete this goal. Please try again.'
      );
    },
  });

  const pendingContributions = useMemo(
    () => (summaryQuery.data?.contributions ?? []).filter((c) => c.status === 'pending'),
    [summaryQuery.data?.contributions]
  );

  const handleViewProof = async (contribution: GoalContributionItem) => {
    if (!contribution.proof_image_path || proofLoadingId) return;
    setProofLoadingId(contribution.id);
    setProofError(null);
    try {
      const signed = await createTransferProofSignedUrl(contribution.proof_image_path);
      setProofModalUrl(signed.signedUrl);
    } catch (err) {
      setProofError(
        err instanceof Error ? err.message : 'Could not open transfer proof image.'
      );
    } finally {
      setProofLoadingId(null);
    }
  };

  const handleCopyAccount = async (accountNumber: string, provider: string) => {
    const outcome = await copyOrShareText(accountNumber, `${provider} Account Number`);
    if (outcome !== 'failed') {
      triggerSelectionHaptic();
    }
    if (outcome === 'copied') {
      setPayoutCopied(true);
      setTimeout(() => setPayoutCopied(false), 2000);
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    const outcome = await copyOrShareText(code, 'Shared Goal Invite Code');
    if (outcome !== 'failed') {
      triggerSelectionHaptic();
    }
    if (outcome === 'copied') {
      setInviteCopied(true);
      setTimeout(() => setInviteCopied(false), 2000);
    }
  };

  const handleLogDeposit = () => {
    const cleaned = depositAmount.trim();
    if (!/^\d+$/.test(cleaned) || BigInt(cleaned) <= 0n) {
      setDepositError('Enter a positive deposit amount in Rupiah using digits only.');
      return;
    }
    const trimmedNote = depositNote.trim();
    if (trimmedNote.length > 280) {
      setDepositError('Note must be 280 characters or fewer.');
      return;
    }
    setDepositError(null);
    setDepositSuccess(null);
    depositMutation.mutate({
      amount: cleaned,
      note: trimmedNote || null,
    });
  };

  const handleConfirmReject = (contributionId: string) => {
    const trimmedReason = rejectionReason.trim();
    if (!trimmedReason) {
      setReviewError('Enter a rejection reason before rejecting a proof.');
      return;
    }
    if (trimmedReason.length > 300) {
      setReviewError('Rejection reason must be 300 characters or fewer.');
      return;
    }
    setReviewError(null);
    reviewMutation.mutate({
      contributionId,
      decision: 'reject',
      reason: trimmedReason,
    });
  };

  if (authLoading) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <LoadingSkeleton rows={4} />
      </ScreenContainer>
    );
  }

  if (!user) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <EmptyStateCard
          title="Sign in to view this goal"
          description="Shared goals are private to active members. Sign in on the Profile tab to view progress."
          primaryActionLabel="Sign In on Profile"
          primaryVariant="lime"
          onPrimaryAction={() => router.push('/(tabs)/profile')}
        />
      </ScreenContainer>
    );
  }

  if (!goalId) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <EmptyStateCard
          title="Goal not found"
          description="No shared goal ID was provided."
          primaryActionLabel="Back to Goals"
          primaryVariant="lime"
          onPrimaryAction={() => router.replace('/(tabs)/goals')}
        />
      </ScreenContainer>
    );
  }

  if (summaryQuery.isLoading) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <LoadingSkeleton rows={4} />
      </ScreenContainer>
    );
  }

  if (summaryQuery.isError || !summaryQuery.data) {
    const errMessage =
      summaryQuery.error instanceof SharedGoalError && summaryQuery.error.code === 'GOAL_NOT_MEMBER'
        ? 'You are not an active member of this shared goal.'
        : 'Unable to sync goal progress.';

    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <ErrorStateCard
          message={errMessage}
          retryLabel="Retry Sync"
          onRetry={() => void summaryQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const { goal, members, contributions, streaks } = summaryQuery.data;
  const heroProgress = clampPercent(goal.progress_percent);
  const isTreasurer = goal.mode === 'treasurer' && goal.is_treasurer === true;

  const sectionTabOptions: readonly SegmentedOption<GoalSectionTab>[] = [
    {
      value: 'transfer',
      label: isTreasurer && pendingContributions.length > 0
        ? `Transfer (${pendingContributions.length})`
        : 'Transfer',
    },
    { value: 'members', label: 'Members' },
    { value: 'manage', label: 'Manage' },
  ];

  const historyFilterOptions: readonly { id: HistoryStatusFilter; label: string }[] = isTreasurer
    ? [
        { id: 'all', label: 'All' },
        { id: 'confirmed', label: 'Confirmed' },
        { id: 'rejected', label: 'Rejected' },
      ]
    : goal.mode === 'treasurer'
      ? [
          { id: 'all', label: 'All' },
          { id: 'pending', label: 'Pending' },
          { id: 'confirmed', label: 'Confirmed' },
          { id: 'rejected', label: 'Rejected' },
        ]
      : [{ id: 'all', label: 'All' }];

  const filteredContributions = contributions.filter((item) => {
    if (isTreasurer && item.status === 'pending') {
      return false;
    }
    if (historyFilter === 'all') return true;
    return item.status === historyFilter;
  });

  const renderPayoutAndUpload = () => (
    <Card variant="surface" className="gap-4">
      {goal.payment_destination ? (
        <View className="gap-2.5">
          <Text className="text-[11px] font-semibold uppercase tracking-[0.44px] text-ink-secondary">
            Treasurer Payout Account
          </Text>
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1 gap-0.5">
              <Text className="text-[15px] font-semibold leading-[20px] text-ink-primary">
                {goal.payment_destination.provider ?? goal.payment_destination.type}{' '}
                {goal.payment_destination.account_number ?? ''}
              </Text>
              {goal.payment_destination.account_name ? (
                <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                  a/n {goal.payment_destination.account_name}
                </Text>
              ) : null}
            </View>
            {goal.payment_destination.account_number ? (
              <Button
                label={payoutCopied ? 'Copied' : 'Copy'}
                variant="sky"
                size="compact"
                icon={
                  payoutCopied ? (
                    <Check
                      size={15}
                      color={DARK_FOREST_COLORS.text.onSky}
                      strokeWidth={ICON_STROKE_WIDTH}
                    />
                  ) : (
                    <Copy
                      size={15}
                      color={DARK_FOREST_COLORS.text.onSky}
                      strokeWidth={ICON_STROKE_WIDTH}
                    />
                  )
                }
                onPress={() =>
                  void handleCopyAccount(
                    goal.payment_destination?.account_number ?? '',
                    goal.payment_destination?.provider ?? 'Treasurer'
                  )
                }
              />
            ) : null}
          </View>
        </View>
      ) : null}

      <View className={goal.payment_destination ? 'border-t border-border-subtle pt-3.5' : ''}>
        <Button
          label="Upload Transfer Proof"
          variant="white"
          fullWidth
          icon={
            <Upload
              size={18}
              color={DARK_FOREST_COLORS.text.onWhite}
              strokeWidth={ICON_STROKE_WIDTH}
            />
          }
          onPress={() => router.push(`/scan/transfer-proof?goalId=${goal.id}`)}
        />
      </View>
    </Card>
  );

  const renderContributionsHistory = (title: string) => (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="font-display text-[17px] leading-[22px] tracking-[-0.17px] text-ink-primary">
          {title}
        </Text>
        <Text className="tabular-nums text-[12px] font-medium text-ink-secondary">
          {filteredContributions.length}{' '}
          {filteredContributions.length === 1 ? 'entry' : 'entries'}
        </Text>
      </View>

      {historyFilterOptions.length > 1 ? (
        <View className="flex-row items-center gap-4 border-b border-border-subtle">
          {historyFilterOptions.map((option) => {
            const active = historyFilter === option.id;
            return (
              <Pressable
                key={option.id}
                onPress={() => {
                  triggerSelectionHaptic();
                  setHistoryFilter(option.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                className={`min-h-[44px] justify-center border-b-2 px-0.5 ${
                  active ? 'border-accent-sky' : 'border-transparent'
                }`}
              >
                <Text
                  className={`text-[13px] ${
                    active ? 'font-semibold text-ink-primary' : 'font-medium text-ink-secondary'
                  }`}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {proofError ? (
        <Text className="text-[13px] font-normal leading-[18px] text-status-error">
          {proofError}
        </Text>
      ) : null}

      {filteredContributions.length === 0 ? (
        <Card variant="secondary">
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            {historyFilter === 'all'
              ? 'No contributions recorded yet. Upload a transfer proof to record the first entry.'
              : `No ${historyFilter} entries yet.`}
          </Text>
        </Card>
      ) : (
        <Card variant="surface" className="gap-0 p-0">
          {filteredContributions.map((item, index) => {
            const pill = statusPillProps(item.status);
            return (
              <View
                key={item.id}
                className={`gap-2 px-4 py-3.5 ${index > 0 ? 'border-t border-border-subtle' : ''}`}
              >
                <View className="flex-row items-start justify-between gap-3">
                  <View className="flex-1 gap-0.5">
                    <Text
                      className="text-[15px] font-medium leading-[20px] text-ink-primary"
                      numberOfLines={1}
                    >
                      {item.display_name}
                    </Text>
                    <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                      {formatDateTimeLabel(item.created_at)}
                    </Text>
                  </View>
                  <View className="items-end gap-1">
                    <CurrencyText amount={item.amount} size="row" tone="light" />
                    <StatusPill label={pill.label} tone={pill.tone} />
                  </View>
                </View>

                {item.note ? (
                  <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                    {item.note}
                  </Text>
                ) : null}

                {item.status === 'rejected' && item.rejection_reason ? (
                  <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                    Rejection reason: {item.rejection_reason}
                  </Text>
                ) : null}

                {item.proof_image_path ? (
                  <View className="pt-0.5">
                    <Button
                      label={proofLoadingId === item.id ? 'Loading Proof...' : 'View Proof'}
                      variant="forest"
                      size="compact"
                      disabled={proofLoadingId === item.id}
                      icon={
                        <Eye
                          size={15}
                          color={DARK_FOREST_COLORS.text.primary}
                          strokeWidth={ICON_STROKE_WIDTH}
                        />
                      }
                      onPress={() => void handleViewProof(item)}
                    />
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>
      )}
    </View>
  );

  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <View className="gap-6">
        {/* Hero Lemon Lime Card (Rule 1: #111A14 & #203627 dark ink ONLY) */}
        <Card variant="focalLime" className="gap-4">
          <View className="flex-row items-start justify-between gap-3">
            <View className="flex-1 gap-1">
              <Text className="font-display-bold text-[24px] leading-[30px] tracking-[-0.48px] text-ink-on-lime">
                {goal.title}
              </Text>
              <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
                {goal.deadline ? `Target date: ${formatDateLabel(goal.deadline)}` : 'No fixed deadline'}
              </Text>
            </View>
            <View className="rounded-pill bg-surface px-2.5 py-1">
              <Text className="text-[11px] font-semibold leading-[14px] tracking-[0.33px] text-ink-primary">
                {goal.mode === 'treasurer' ? 'Treasurer Mode' : 'Self-Managed'}
              </Text>
            </View>
          </View>

          <View className="gap-1">
            <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
              Confirmed Total
            </Text>
            <CurrencyText
              amount={goal.confirmed_total}
              size="hero"
              tone="onLime"
              animated
              fullSpinOnMount
            />
            <View className="flex-row items-end justify-between gap-2 pt-0.5">
              <View className="flex-row items-end gap-1">
                <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
                  of
                </Text>
                <CurrencyText
                  amount={goal.target_amount}
                  size="meta"
                  tone="onLime"
                  animated
                  fullSpinOnMount
                />
                <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
                  target
                </Text>
              </View>
              <Text className="tabular-nums text-[13px] font-bold leading-[18px] text-ink-on-lime">
                {heroProgress}%
              </Text>
            </View>
          </View>

          <View className="relative rounded-pill bg-surface-secondary p-0.5">
            <AnimatedProgressBar
              percent={heroProgress}
              tone="lime"
              height={8}
              accessibilityLabel={`${goal.title} progress ${heroProgress} percent`}
            />
            <FlatCelebrationBurst triggerKey={celebrationKey} />
          </View>
        </Card>

        {/* Single Section Navigation (matte surface active pill keeps #E8FF40 Hero Card as sole focal block) */}
        <SlidingSegmentedControl
          options={sectionTabOptions}
          value={activeTab}
          onChange={setActiveTab}
          accent="surface"
          accessibilityLabel="Goal sections"
        />

        {/* TAB 1: TRANSFER */}
        {activeTab === 'transfer' ? (
          goal.mode === 'treasurer' ? (
            <View className="gap-5">
              {/* Pending Proof Review Queue pinned at TOP for Treasurer whenever items need action */}
              {isTreasurer && (pendingContributions.length > 0 || showConfirmStamp || reviewFeedback || reviewError) ? (
                <View className="gap-3">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="font-display text-[17px] leading-[22px] tracking-[-0.17px] text-ink-primary">
                      Needs Review
                    </Text>
                    <StatusPill
                      label={`${pendingContributions.length} pending`}
                      tone={pendingContributions.length > 0 ? 'sky' : 'darkSky'}
                    />
                  </View>

                  {showConfirmStamp || reviewFeedback ? (
                    <View className="flex-row flex-wrap items-center gap-2">
                      <ConfirmStamp
                        key={confirmStampKey}
                        visible={showConfirmStamp}
                        label="Confirmed"
                      />
                      {reviewFeedback ? (
                        <Text className="text-[13px] font-normal leading-[18px] text-accent-sky">
                          {reviewFeedback}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  {reviewError ? (
                    <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                      {reviewError}
                    </Text>
                  ) : null}

                  {pendingContributions.length > 0 ? (
                    <Card variant="surface" className="gap-0 p-0">
                      {pendingContributions.map((item, index) => {
                        const isRejecting = rejectingId === item.id;
                        return (
                          <View
                            key={item.id}
                            className={`gap-2.5 px-4 py-3.5 ${
                              index > 0 ? 'border-t border-border-subtle' : ''
                            }`}
                          >
                            <View className="flex-row items-center justify-between gap-2.5">
                              <View className="flex-1 flex-row items-center gap-2.5">
                                <InitialAvatar
                                  initials={getInitials(item.display_name)}
                                  size={36}
                                  accessibilityLabel={item.display_name}
                                />
                                <View className="flex-1">
                                  <Text
                                    className="text-[14px] font-semibold leading-[19px] text-ink-primary"
                                    numberOfLines={1}
                                  >
                                    {item.display_name}
                                  </Text>
                                  <Text className="text-[11px] font-normal leading-[15px] text-ink-secondary">
                                    {formatDateTimeLabel(item.created_at)}
                                  </Text>
                                </View>
                              </View>
                              <CurrencyText amount={item.amount} size="row" tone="light" />
                            </View>

                            {item.note ? (
                              <Text
                                className="text-[12px] font-normal leading-[16px] text-ink-secondary"
                                numberOfLines={2}
                              >
                                Note: {item.note}
                              </Text>
                            ) : null}

                            <View>
                              <View className="flex-row flex-wrap gap-2">
                                {item.proof_image_path ? (
                                  <Button
                                    label={proofLoadingId === item.id ? 'Loading...' : 'View'}
                                    variant="sky"
                                    size="compact"
                                    disabled={proofLoadingId === item.id}
                                    icon={
                                      <Eye
                                        size={14}
                                        color={DARK_FOREST_COLORS.text.onSky}
                                        strokeWidth={ICON_STROKE_WIDTH}
                                      />
                                    }
                                    onPress={() => void handleViewProof(item)}
                                  />
                                ) : null}
                                <Button
                                  label="Confirm"
                                  variant="lime"
                                  size="compact"
                                  disabled={reviewMutation.isPending}
                                  onPress={() => {
                                    setReviewError(null);
                                    setReviewFeedback(null);
                                    reviewMutation.mutate({
                                      contributionId: item.id,
                                      decision: 'confirm',
                                    });
                                  }}
                                />
                                <Button
                                  label="Reject"
                                  variant="forest"
                                  size="compact"
                                  disabled={reviewMutation.isPending}
                                  onPress={() => {
                                    triggerSelectionHaptic();
                                    setReviewError(null);
                                    setRejectingId(isRejecting ? null : item.id);
                                    setRejectionReason('');
                                  }}
                                />
                              </View>

                              <AnimatedAccordion expanded={isRejecting}>
                                <View className="pt-3">
                                  <View className="gap-2 border-t border-border-subtle pt-2.5">
                                    <Text className="text-[12px] font-medium leading-[16px] text-ink-primary">
                                      Rejection Reason (Required)
                                    </Text>
                                    <TextInput
                                      value={rejectionReason}
                                      onChangeText={setRejectionReason}
                                      placeholder="For example: Receipt amount does not match transfer"
                                      placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                                      accessibilityLabel="Rejection reason"
                                      className="min-h-[44px] rounded-input border border-border-subtle bg-canvas px-3 text-[14px] text-ink-primary"
                                    />
                                    <View className="flex-row gap-2">
                                      <Button
                                        label={
                                          reviewMutation.isPending
                                            ? 'Submitting...'
                                            : 'Submit Rejection'
                                        }
                                        variant="white"
                                        size="compact"
                                        disabled={reviewMutation.isPending}
                                        onPress={() => handleConfirmReject(item.id)}
                                      />
                                      <Button
                                        label="Cancel"
                                        variant="forest"
                                        size="compact"
                                        onPress={() => {
                                          setRejectingId(null);
                                          setRejectionReason('');
                                        }}
                                      />
                                    </View>
                                  </View>
                                </View>
                              </AnimatedAccordion>
                            </View>
                          </View>
                        );
                      })}
                    </Card>
                  ) : null}
                </View>
              ) : null}

              {renderPayoutAndUpload()}
              {renderContributionsHistory(isTreasurer ? 'Reviewed History' : 'Transfer History')}
            </View>
          ) : (
            /* Self-Managed Mode Sections */
            <View className="gap-5">
              <View className="gap-4">
                <View className="gap-2">
                  <View className="flex-row gap-3">
                    <Card variant="surface" className="flex-1 gap-2">
                      <Text className="text-[11px] font-semibold uppercase tracking-[0.44px] text-ink-secondary">
                        Personal Streak
                      </Text>
                      <StatusPill
                        label={formatStreakLabel(streaks.personal_weeks)}
                        tone={streaks.personal_weeks > 0 ? 'sky' : 'darkSky'}
                      />
                    </Card>
                    <Card variant="surface" className="flex-1 gap-2">
                      <Text className="text-[11px] font-semibold uppercase tracking-[0.44px] text-ink-secondary">
                        Group Streak
                      </Text>
                      <StatusPill
                        label={formatStreakLabel(streaks.group_weeks)}
                        tone={streaks.group_weeks > 0 ? 'sky' : 'darkSky'}
                      />
                    </Card>
                  </View>
                  <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                    Weekly ISO streak window: {streaks.timezone}
                  </Text>
                </View>

                <Card variant="surface" className="gap-4">
                  <View className="gap-0.5">
                    <Text className="font-display text-[16px] leading-[22px] text-ink-primary">
                      Log Deposit
                    </Text>
                    <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                      Record a deposit saved in your own account (confirmed immediately).
                    </Text>
                  </View>

                  <View className="gap-2">
                    <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                      Amount (Rp)
                    </Text>
                    <TextInput
                      value={formatRupiahInput(depositAmount)}
                      onChangeText={(text) => setDepositAmount(parseRupiahInput(text))}
                      placeholder="250.000"
                      placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                      keyboardType="number-pad"
                      accessibilityLabel="Deposit amount in Rupiah"
                      className="tabular-nums min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                    />
                  </View>

                  <View className="gap-2">
                    <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                      Note (Optional)
                    </Text>
                    <TextInput
                      value={depositNote}
                      onChangeText={setDepositNote}
                      placeholder="Weekly pocket deposit"
                      placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                      accessibilityLabel="Optional deposit note"
                      className="min-h-[48px] rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                    />
                  </View>

                  {depositError ? (
                    <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                      {depositError}
                    </Text>
                  ) : null}
                  {depositSuccess ? (
                    <Text className="text-[13px] font-normal leading-[18px] text-accent-sky">
                      {depositSuccess}
                    </Text>
                  ) : null}

                  <Button
                    label={depositMutation.isPending ? 'Logging Deposit...' : 'Log Personal Deposit'}
                    variant="white"
                    fullWidth
                    disabled={depositMutation.isPending}
                    onPress={handleLogDeposit}
                  />
                </Card>
              </View>

              {renderContributionsHistory('Recent Deposits')}
            </View>
          )
        ) : null}

        {/* TAB 2: MEMBERS */}
        {activeTab === 'members' ? (
          <View className="gap-3">
            <Text className="font-display text-[17px] leading-[22px] tracking-[-0.17px] text-ink-primary">
              Members ({members.length})
            </Text>

            <Card variant="surface" className="gap-4">
              {members.map((member, index) => {
                const targetBase =
                  member.personal_target && BigInt(member.personal_target) > 0n
                    ? member.personal_target
                    : goal.target_amount;
                const memberPercent = clampPercent(
                  calculateGoalProgressPercent(member.confirmed_total, targetBase)
                );
                const pendingVal = /^\d+$/.test(member.pending_total)
                  ? BigInt(member.pending_total)
                  : 0n;

                return (
                  <View
                    key={member.user_id}
                    className={`gap-2.5 ${index > 0 ? 'border-t border-border-subtle pt-4' : ''}`}
                  >
                    <View className="flex-row items-center justify-between gap-3">
                      <View className="flex-1 flex-row items-center gap-3">
                        <InitialAvatar
                          initials={getInitials(member.display_name)}
                          size={36}
                          accessibilityLabel={member.display_name}
                        />
                        <View className="flex-1 gap-0.5">
                          <View className="flex-row flex-wrap items-center gap-1.5">
                            <Text
                              className="text-[15px] font-medium leading-[20px] text-ink-primary"
                              numberOfLines={1}
                            >
                              {member.display_name}
                            </Text>
                            <StatusPill
                              label={roleLabel(member.role, member.is_admin)}
                              tone={member.role === 'treasurer' ? 'sky' : 'darkSky'}
                            />
                          </View>
                          <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                            @{member.username}
                          </Text>
                        </View>
                      </View>

                      <View className="items-end">
                        <CurrencyText
                          amount={member.confirmed_total}
                          size="row"
                          tone="light"
                          animated
                          fullSpinOnMount
                        />
                        {member.personal_target && BigInt(member.personal_target) > 0n ? (
                          <View className="flex-row items-end gap-1">
                            <Text className="text-[11px] leading-[16px] font-normal text-ink-secondary">
                              /
                            </Text>
                            <CurrencyText
                              amount={member.personal_target}
                              size="meta"
                              tone="muted"
                              animated
                              fullSpinOnMount
                            />
                          </View>
                        ) : null}
                      </View>
                    </View>

                    <AnimatedProgressBar
                      percent={memberPercent}
                      tone={memberPercent >= 100 ? 'lime' : 'sky'}
                      height={6}
                      accessibilityLabel={`${member.display_name} progress ${memberPercent} percent`}
                    />

                    <View className="flex-row flex-wrap items-center justify-between gap-2">
                      {pendingVal > 0n ? (
                        <View className="flex-row items-center gap-1">
                          <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                            Pending:
                          </Text>
                          <CurrencyText amount={member.pending_total} size="meta" tone="muted" />
                        </View>
                      ) : (
                        <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                          {memberPercent}% of {member.personal_target ? 'personal' : 'group'} target
                        </Text>
                      )}

                      {goal.mode === 'self_managed' && member.personal_streak_weeks > 0 ? (
                        <StatusPill
                          label={formatStreakLabel(member.personal_streak_weeks)}
                          tone="darkSky"
                        />
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </Card>
          </View>
        ) : null}

        {/* TAB 3: MANAGE (Single unified matte container with hairline dividers) */}
        {activeTab === 'manage' ? (
          <View className="gap-3">
            <Card variant="surface" className="gap-0 p-0">
              {/* Goal metadata rows */}
              <View className="flex-row items-center justify-between gap-3 px-4 py-3.5">
                <Text className="text-[13px] text-ink-secondary">Mode</Text>
                <Text className="text-[14px] font-medium text-ink-primary">
                  {goal.mode === 'treasurer' ? 'Treasurer' : 'Self-Managed'}
                </Text>
              </View>
              <View className="flex-row items-center justify-between gap-3 border-t border-border-subtle px-4 py-3.5">
                <Text className="text-[13px] text-ink-secondary">Target Date</Text>
                <Text className="text-[14px] font-medium text-ink-primary">
                  {goal.deadline ? formatDateLabel(goal.deadline) : 'None'}
                </Text>
              </View>
              <View className="flex-row items-center justify-between gap-3 border-t border-border-subtle px-4 py-3.5">
                <Text className="text-[13px] text-ink-secondary">Members</Text>
                <Text className="tabular-nums text-[14px] font-medium text-ink-primary">
                  {members.length}
                </Text>
              </View>

              {/* Invite Code row: STRICTLY Admin Only */}
              {goal.is_admin === true ? (
                <View className="border-t border-border-subtle px-4 py-3.5">
                  <View className="flex-row items-center justify-between gap-3">
                    <View className="flex-row items-center gap-2">
                      <KeyRound
                        size={16}
                        color={DARK_FOREST_COLORS.accent.sky}
                        strokeWidth={ICON_STROKE_WIDTH}
                      />
                      <Text className="text-[14px] font-medium text-ink-primary">
                        Invite Code
                      </Text>
                    </View>
                    <Button
                      label={
                        revealInviteMutation.isPending
                          ? 'Loading...'
                          : inviteCode
                            ? inviteExpanded
                              ? 'Hide'
                              : 'Show'
                            : 'Reveal'
                      }
                      variant="forest"
                      size="compact"
                      disabled={revealInviteMutation.isPending}
                      onPress={() => {
                        if (inviteCode) {
                          triggerSelectionHaptic();
                          setInviteExpanded((prev) => !prev);
                        } else {
                          revealInviteMutation.mutate();
                        }
                      }}
                    />
                  </View>

                  <AnimatedAccordion expanded={Boolean(inviteCode) && inviteExpanded}>
                    <View className="gap-2.5 pt-3">
                      <View className="rounded-input border border-border-subtle bg-canvas px-3.5 py-2.5">
                        <Text
                          selectable
                          className="tabular-nums text-[14px] font-medium leading-[20px] text-ink-primary"
                        >
                          {inviteCode ?? ''}
                        </Text>
                      </View>
                      <View className="flex-row flex-wrap gap-2">
                        <Button
                          label={inviteCopied ? 'Copied' : 'Copy'}
                          variant="sky"
                          size="compact"
                          icon={
                            inviteCopied ? (
                              <Check
                                size={15}
                                color={DARK_FOREST_COLORS.text.onSky}
                                strokeWidth={ICON_STROKE_WIDTH}
                              />
                            ) : (
                              <Copy
                                size={15}
                                color={DARK_FOREST_COLORS.text.onSky}
                                strokeWidth={ICON_STROKE_WIDTH}
                              />
                            )
                          }
                          onPress={() => {
                            if (inviteCode) {
                              void handleCopyInviteCode(inviteCode);
                            }
                          }}
                        />
                        <Button
                          label={rotateInviteMutation.isPending ? 'Rotating...' : 'Rotate'}
                          variant="forest"
                          size="compact"
                          disabled={rotateInviteMutation.isPending}
                          icon={
                            <RefreshCw
                              size={15}
                              color={DARK_FOREST_COLORS.text.primary}
                              strokeWidth={ICON_STROKE_WIDTH}
                            />
                          }
                          onPress={() => rotateInviteMutation.mutate()}
                        />
                      </View>
                    </View>
                  </AnimatedAccordion>

                  {inviteNotice ? (
                    <Text className="pt-2 text-[12px] font-normal leading-[16px] text-accent-sky">
                      {inviteNotice}
                    </Text>
                  ) : null}
                  {inviteError ? (
                    <Text className="pt-2 text-[12px] font-normal leading-[16px] text-status-error">
                      {inviteError}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {/* Delete Goal row: STRICTLY Admin Only */}
              {goal.is_admin === true ? (
                <View className="border-t border-border-subtle px-4 py-3.5">
                  <View className="flex-row items-center justify-between gap-3">
                    <View className="flex-row items-center gap-2">
                      <Trash2
                        size={16}
                        color={DARK_FOREST_COLORS.status.error}
                        strokeWidth={ICON_STROKE_WIDTH}
                      />
                      <Text className="text-[14px] font-medium text-status-error">
                        Delete Goal
                      </Text>
                    </View>
                    <Button
                      label={deleteConfirmExpanded ? 'Cancel' : 'Delete'}
                      variant="forest"
                      size="compact"
                      disabled={deleteGoalMutation.isPending}
                      onPress={() => {
                        triggerSelectionHaptic();
                        setDeleteError(null);
                        setDeleteConfirmExpanded((prev) => !prev);
                      }}
                    />
                  </View>

                  <AnimatedAccordion expanded={deleteConfirmExpanded}>
                    <View className="gap-2.5 pt-3">
                      <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                        Delete &ldquo;{goal.title}&rdquo; for all members?
                      </Text>
                      <View className="flex-row flex-wrap gap-2">
                        <Pressable
                          onPress={() => {
                            setDeleteError(null);
                            deleteGoalMutation.mutate();
                          }}
                          disabled={deleteGoalMutation.isPending}
                          accessibilityRole="button"
                          accessibilityLabel={`Confirm delete goal ${goal.title}`}
                          className={`min-h-[44px] flex-row items-center justify-center gap-1.5 rounded-input bg-status-error px-4 ${
                            deleteGoalMutation.isPending ? 'opacity-60' : ''
                          }`}
                        >
                          <Trash2
                            size={15}
                            color={DARK_FOREST_COLORS.bg.canvas}
                            strokeWidth={ICON_STROKE_WIDTH}
                          />
                          <Text className="text-[14px] font-semibold text-canvas">
                            {deleteGoalMutation.isPending ? 'Deleting...' : 'Confirm Delete'}
                          </Text>
                        </Pressable>
                        <Button
                          label="Cancel"
                          variant="forest"
                          size="compact"
                          disabled={deleteGoalMutation.isPending}
                          onPress={() => {
                            setDeleteError(null);
                            setDeleteConfirmExpanded(false);
                          }}
                        />
                      </View>
                    </View>
                  </AnimatedAccordion>

                  {deleteError ? (
                    <Text className="pt-2 text-[12px] font-normal leading-[16px] text-status-error">
                      {deleteError}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </Card>

            <Text className="px-1 text-[11px] font-normal leading-[16px] text-ink-secondary">
              saveyourupiah tracks progress only and never holds or transfers funds.
            </Text>
          </View>
        ) : null}
      </View>

      {/* Proof Viewer Modal (5-minute signed URL) */}
      <Modal
        visible={Boolean(proofModalUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setProofModalUrl(null)}
      >
        <View className="flex-1 items-center justify-center bg-canvas/95 p-5">
          <View className="w-full max-w-[440px] gap-4 rounded-hero border border-border-subtle bg-surface p-5">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="font-display text-[16px] leading-[22px] text-ink-primary">
                Transfer Proof
              </Text>
              <Pressable
                onPress={() => setProofModalUrl(null)}
                accessibilityRole="button"
                accessibilityLabel="Close transfer proof preview"
                className="min-h-[44px] min-w-[44px] items-center justify-center rounded-pill bg-canvas"
              >
                <X
                  size={18}
                  color={DARK_FOREST_COLORS.text.primary}
                  strokeWidth={ICON_STROKE_WIDTH}
                />
              </Pressable>
            </View>

            {proofModalUrl ? (
              <View className="overflow-hidden rounded-card border border-border-subtle bg-canvas">
                <Image
                  source={{ uri: proofModalUrl }}
                  accessibilityLabel="Submitted transfer proof"
                  style={{ width: '100%', height: 340 }}
                  resizeMode="contain"
                />
              </View>
            ) : null}

            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
              Temporary private link valid for 5 minutes.
            </Text>

            <Button
              label="Close"
              variant="white"
              fullWidth
              onPress={() => setProofModalUrl(null)}
            />
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}
