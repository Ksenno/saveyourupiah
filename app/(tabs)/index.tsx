import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Share, Text, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Share2,
  Trash2,
  Users,
} from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CurrencyText } from '@/components/ui/CurrencyText';
import { InitialAvatar } from '@/components/ui/InitialAvatar';
import {
  AnimatedAccordion,
  AnimatedProgressBar,
  FadeInEntrance,
  FlatCelebrationBurst,
} from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard, ErrorStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/hooks/useAuth';
import {
  listMySharedGoals,
  sharedGoalKeys,
  type SharedGoalListItem,
} from '@/lib/api/sharedGoals';
import {
  deleteSplitBill,
  getBillShareLink,
  listMySplitBills,
  setSplitParticipantPaid,
  type SplitBillSummary,
} from '@/lib/api/splitBills';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { triggerNotificationHaptic, triggerSelectionHaptic } from '@/utils/haptics';
import {
  applyOptimisticDeleteBill,
  applyOptimisticParticipantPaid,
  computePendingToCollect,
  formatBillStatusLabel,
  getBillPaidCounts,
  splitBillKeys,
} from '@/utils/splitBillSummary';

const MAX_HOME_GOALS = 3;
const MAX_HOME_BILLS = 5;

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function formatDateLabel(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SY';
  if (parts.length === 1) return (parts[0] ?? 'SY').slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
}

function pickHomeGoals(goals: SharedGoalListItem[]): SharedGoalListItem[] {
  if (goals.length <= 1) return goals;
  const urgentIndex = goals.findIndex((g) => g.is_treasurer && g.pending_count > 0);
  if (urgentIndex > 0) {
    const urgent = goals[urgentIndex]!;
    const rest = goals.filter((_, idx) => idx !== urgentIndex);
    return [urgent, ...rest].slice(0, MAX_HOME_GOALS);
  }
  return goals.slice(0, MAX_HOME_GOALS);
}

async function shareOrCopyUrl(url: string, title: string): Promise<'shared' | 'copied' | 'failed'> {
  if (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(url);
      return 'copied';
    } catch {
      return 'failed';
    }
  }
  try {
    await Share.share({ message: url, title });
    return 'shared';
  } catch {
    return 'failed';
  }
}

function buildPublicBillUrl(token: string): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/bill/${encodeURIComponent(token)}`;
  }
  const baseUrl = (process.env.EXPO_PUBLIC_APP_URL ?? 'https://saveyourupiah.app').replace(
    /\/+$/,
    '',
  );
  return `${baseUrl}/bill/${encodeURIComponent(token)}`;
}

const PendingToCollectCard = React.memo(function PendingToCollectCard({
  total,
  unpaidPeopleCount,
  unpaidBillCount,
  billCount,
  useLimeFocal,
  onScanPress,
}: {
  total: bigint;
  unpaidPeopleCount: number;
  unpaidBillCount: number;
  billCount: number;
  useLimeFocal: boolean;
  onScanPress: () => void;
}) {
  const peopleLabel = unpaidPeopleCount === 1 ? 'person' : 'people';
  const billsLabel = unpaidBillCount === 1 ? 'bill' : 'bills';
  const subtitle =
    total > 0n
      ? `From ${unpaidPeopleCount} ${peopleLabel} across ${unpaidBillCount} ${billsLabel}`
      : billCount === 1
        ? '1 split bill saved · All settled'
        : `${billCount} split bills saved · All settled`;

  if (useLimeFocal) {
    return (
      <Card variant="focalLime" className="gap-4">
        <View className="gap-1">
          <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
            Pending to Collect
          </Text>
          <CurrencyText amount={total} size="hero" tone="onLime" animated fullSpinOnMount />
          <Text className="text-[13px] font-medium leading-[18px] text-ink-on-lime-muted">
            {subtitle}
          </Text>
        </View>
        <Button label="Scan Receipt" variant="forest" onPress={onScanPress} fullWidth />
      </Card>
    );
  }

  return (
    <Card variant="surface" className="gap-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-1">
          <Text className="text-[12px] font-medium leading-[16px] text-ink-secondary">
            Pending to Collect
          </Text>
          <CurrencyText amount={total} size="hero" tone="light" animated fullSpinOnMount />
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            {subtitle}
          </Text>
        </View>
        <StatusPill label={total > 0n ? 'Open' : 'Settled'} tone={total > 0n ? 'sky' : 'darkSky'} />
      </View>
      <Button label="Scan Receipt" variant="white" onPress={onScanPress} fullWidth />
    </Card>
  );
});

const RecentSplitBillCard = React.memo(function RecentSplitBillCard({
  bill,
  currentUserId,
  parentOpen,
  expanded,
  onToggleExpand,
  onToggleParticipantPaid,
  onOpenBillLink,
  onShareBillLink,
  linkLoading,
  linkFeedback,
  confirmingDelete,
  onStartDelete,
  onCancelDelete,
  onConfirmDelete,
  deleting,
}: {
  bill: SplitBillSummary;
  currentUserId: string;
  parentOpen: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onToggleParticipantPaid: (participantId: string, nextPaid: boolean) => void;
  onOpenBillLink: () => void;
  onShareBillLink: () => void;
  linkLoading: boolean;
  linkFeedback: string | null;
  confirmingDelete: boolean;
  onStartDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  deleting: boolean;
}) {
  const { paidCount, totalCount, isAllPaid } = getBillPaidCounts(bill);

  return (
    <View className="overflow-hidden rounded-card border border-border-subtle bg-canvas">
      <Pressable
        onPress={onToggleExpand}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${bill.title}, ${formatBillStatusLabel(paidCount, totalCount)}`}
        className="gap-2.5 p-4 active:bg-surface-secondary"
      >
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1 gap-1">
            <Text
              className="font-display text-[17px] leading-[22px] tracking-[-0.17px] text-ink-primary"
              numberOfLines={1}
            >
              {bill.title}
            </Text>
            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
              {formatDateLabel(bill.created_at)} · {bill.is_host ? 'Host' : 'Joined'}
            </Text>
          </View>
          <View className="flex-row items-center gap-2">
            <StatusPill
              label={formatBillStatusLabel(paidCount, totalCount)}
              tone={isAllPaid ? 'darkSky' : 'sky'}
            />
            {expanded ? (
              <ChevronUp
                size={18}
                color={DARK_FOREST_COLORS.text.secondary}
                strokeWidth={ICON_STROKE_WIDTH}
              />
            ) : (
              <ChevronDown
                size={18}
                color={DARK_FOREST_COLORS.text.secondary}
                strokeWidth={ICON_STROKE_WIDTH}
              />
            )}
          </View>
        </View>

        <View className="flex-row items-baseline justify-between gap-2">
          <CurrencyText
            amount={bill.grand_total}
            size="title"
            tone="light"
            animated={parentOpen}
            fullSpinOnMount
          />
          <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
            {totalCount} {totalCount === 1 ? 'person' : 'people'}
          </Text>
        </View>
      </Pressable>

      <AnimatedAccordion expanded={expanded}>
        <View className="gap-3 border-t border-border-subtle px-4 py-3.5">
          <View className="gap-2.5">
            {bill.participants.map((participant) => {
              const isSelf = participant.user_id === currentUserId;
              return (
                <View
                  key={participant.id}
                  className="flex-row items-center justify-between gap-2.5"
                >
                  <View className="flex-1 flex-row items-center gap-2.5">
                    <InitialAvatar
                      initials={getInitials(participant.display_name_snapshot)}
                      size={36}
                      selected={participant.is_paid}
                      accessibilityLabel={participant.display_name_snapshot}
                    />
                    <View className="flex-1">
                      <Text
                        className="text-[14px] font-medium leading-[19px] text-ink-primary"
                        numberOfLines={1}
                      >
                        {participant.display_name_snapshot}
                        {isSelf ? ' (You)' : ''}
                      </Text>
                      <CurrencyText
                        amount={participant.calculated_total}
                        size="meta"
                        tone="muted"
                        animated={expanded}
                        fullSpinOnMount
                      />
                    </View>
                  </View>

                  {bill.is_host ? (
                    <Pressable
                      onPress={() => onToggleParticipantPaid(participant.id, !participant.is_paid)}
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${participant.display_name_snapshot} as ${
                        participant.is_paid ? 'unpaid' : 'paid'
                      }`}
                      className={`min-h-[36px] min-w-[74px] items-center justify-center rounded-pill px-3 ${
                        participant.is_paid
                          ? 'bg-accent-sky'
                          : 'border border-border-subtle bg-surface-secondary'
                      }`}
                    >
                      <Text
                        className={`text-[11px] font-semibold leading-[14px] tracking-[0.33px] ${
                          participant.is_paid ? 'text-ink-on-sky' : 'text-ink-secondary'
                        }`}
                      >
                        {participant.is_paid ? 'Paid' : 'Unpaid'}
                      </Text>
                    </Pressable>
                  ) : (
                    <StatusPill
                      label={participant.is_paid ? 'Paid' : 'Unpaid'}
                      tone={participant.is_paid ? 'sky' : 'darkSky'}
                    />
                  )}
                </View>
              );
            })}
          </View>

          {bill.is_host ? (
            <View className="gap-2 border-t border-border-subtle pt-3">
              {bill.share_enabled ? (
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <Button
                      label={linkLoading ? 'Opening...' : 'View Bill'}
                      variant="white"
                      size="compact"
                      fullWidth
                      disabled={linkLoading || deleting}
                      icon={
                        <ExternalLink
                          size={14}
                          color={DARK_FOREST_COLORS.text.onWhite}
                          strokeWidth={ICON_STROKE_WIDTH}
                        />
                      }
                      onPress={onOpenBillLink}
                    />
                  </View>
                  <View className="flex-1">
                    <Button
                      label={linkLoading ? 'Loading...' : 'Share Link'}
                      variant="forest"
                      size="compact"
                      fullWidth
                      disabled={linkLoading || deleting}
                      icon={
                        <Share2
                          size={14}
                          color={DARK_FOREST_COLORS.text.primary}
                          strokeWidth={ICON_STROKE_WIDTH}
                        />
                      }
                      onPress={onShareBillLink}
                    />
                  </View>
                </View>
              ) : null}

              {linkFeedback ? (
                <Text className="text-[12px] font-normal leading-[16px] text-accent-sky">
                  {linkFeedback}
                </Text>
              ) : null}

              {!confirmingDelete ? (
                <Pressable
                  onPress={onStartDelete}
                  disabled={deleting}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete split bill ${bill.title}`}
                  className="min-h-[40px] flex-row items-center justify-center gap-1.5 rounded-input border border-status-error/40 bg-canvas px-3 active:bg-surface-secondary"
                >
                  <Trash2
                    size={14}
                    color={DARK_FOREST_COLORS.status.error}
                    strokeWidth={ICON_STROKE_WIDTH}
                  />
                  <Text className="text-[13px] font-medium leading-[18px] text-status-error">
                    Delete Bill
                  </Text>
                </Pressable>
              ) : (
                <View className="gap-2 rounded-input border border-status-error/40 bg-canvas p-3">
                  <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                    Delete &quot;{bill.title}&quot; permanently? Shared links will stop working.
                  </Text>
                  <View className="flex-row gap-2">
                    <Pressable
                      onPress={onConfirmDelete}
                      disabled={deleting}
                      accessibilityRole="button"
                      accessibilityLabel={`Confirm delete ${bill.title}`}
                      className={`min-h-[40px] flex-1 items-center justify-center rounded-input bg-status-error px-3 ${
                        deleting ? 'opacity-60' : ''
                      }`}
                    >
                      <Text className="text-[13px] font-semibold leading-[18px] text-ink-on-lime">
                        {deleting ? 'Deleting...' : 'Confirm Delete'}
                      </Text>
                    </Pressable>
                    <Button
                      label="Cancel"
                      variant="forest"
                      size="compact"
                      haptic={false}
                      disabled={deleting}
                      onPress={onCancelDelete}
                    />
                  </View>
                </View>
              )}
            </View>
          ) : null}
        </View>
      </AnimatedAccordion>
    </View>
  );
});

const HomeHeroGoalCard = React.memo(function HomeHeroGoalCard({
  goal,
  useLimeFocal,
  onPress,
}: {
  goal: SharedGoalListItem;
  useLimeFocal: boolean;
  onPress: () => void;
}) {
  const progress = clampPercent(goal.progress_percent);
  const [celebrationKey, setCelebrationKey] = useState(0);
  const celebratedGoalIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (progress < 100 || celebratedGoalIdRef.current === goal.id) {
      return;
    }
    celebratedGoalIdRef.current = goal.id;
    triggerNotificationHaptic('success');
    setCelebrationKey((prev) => prev + 1);
  }, [goal.id, progress]);

  const badgeText =
    goal.is_treasurer && goal.pending_count > 0
      ? `${goal.pending_count} to review`
      : goal.mode === 'treasurer'
        ? 'Treasurer Mode'
        : 'Self-Managed';

  if (!useLimeFocal) {
    return (
      <HomeSecondaryGoalCard goal={goal} onPress={onPress} />
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open shared goal ${goal.title}`}
      style={({ pressed }) => [pressed ? { opacity: 0.92 } : undefined]}
      className="gap-4 rounded-hero bg-accent-lime p-5"
    >
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-1">
          <Text
            className="font-display-bold text-[24px] leading-[30px] tracking-[-0.48px] text-ink-on-lime"
            numberOfLines={2}
          >
            {goal.title}
          </Text>
          <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
            {goal.deadline ? `Target date: ${formatDateLabel(goal.deadline)}` : 'No fixed deadline'}
          </Text>
        </View>
        <View className="rounded-pill bg-surface px-2.5 py-1">
          <Text className="text-[11px] font-semibold leading-[14px] tracking-[0.33px] text-ink-primary">
            {badgeText}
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
        <View className="flex-row items-center justify-between gap-2 pt-0.5">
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
            {progress}%
          </Text>
        </View>
      </View>

      <View className="relative rounded-pill bg-surface-secondary p-0.5">
        <AnimatedProgressBar
          percent={progress}
          tone="lime"
          height={8}
          accessibilityLabel={`${goal.title} progress ${progress} percent`}
        />
        <FlatCelebrationBurst triggerKey={celebrationKey} />
      </View>
    </Pressable>
  );
});

const HomeSecondaryGoalCard = React.memo(function HomeSecondaryGoalCard({
  goal,
  onPress,
}: {
  goal: SharedGoalListItem;
  onPress: () => void;
}) {
  const progress = clampPercent(goal.progress_percent);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open shared goal ${goal.title}`}
      style={({ pressed }) => [pressed ? { opacity: 0.9 } : undefined]}
    >
      <Card variant="surface" className="gap-3.5">
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1 gap-1.5">
            <View className="flex-row flex-wrap items-center gap-1.5">
              <StatusPill
                label={goal.mode === 'treasurer' ? 'Treasurer' : 'Self-Managed'}
                tone={
                  goal.is_treasurer && goal.pending_count > 0
                    ? 'darkSky'
                    : goal.mode === 'treasurer'
                      ? 'sky'
                      : 'darkSky'
                }
              />
              {goal.is_treasurer && goal.pending_count > 0 ? (
                <StatusPill label={`${goal.pending_count} to review`} tone="sky" />
              ) : null}
            </View>
            <Text
              className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary"
              numberOfLines={2}
            >
              {goal.title}
            </Text>
          </View>
          <View className="pt-1" accessibilityElementsHidden importantForAccessibility="no">
            <ChevronRight
              size={18}
              color={DARK_FOREST_COLORS.text.secondary}
              strokeWidth={ICON_STROKE_WIDTH}
            />
          </View>
        </View>

        <View className="gap-1.5">
          <View className="flex-row items-baseline justify-between gap-2">
            <CurrencyText
              amount={goal.confirmed_total}
              size="title"
              tone="light"
              animated
              fullSpinOnMount
            />
            <Text className="tabular-nums text-[12px] font-semibold leading-[16px] text-accent-sky">
              {progress}%
            </Text>
          </View>
          <View className="flex-row items-end gap-1">
            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">of</Text>
            <CurrencyText
              amount={goal.target_amount}
              size="meta"
              tone="muted"
              animated
              fullSpinOnMount
            />
            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
              confirmed target
            </Text>
          </View>
        </View>

        <AnimatedProgressBar
          percent={progress}
          tone="lime"
          height={8}
          accessibilityLabel={`${goal.title} progress ${progress} percent`}
        />

        <View className="flex-row items-center justify-between gap-2 border-t border-border-subtle pt-3">
          <View className="flex-row items-center gap-1.5">
            <Users
              size={14}
              color={DARK_FOREST_COLORS.text.secondary}
              strokeWidth={ICON_STROKE_WIDTH}
            />
            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
              {goal.member_count} {goal.member_count === 1 ? 'member' : 'members'}
            </Text>
          </View>
          <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
            {goal.deadline ? `Due ${formatDateLabel(goal.deadline)}` : 'No deadline'}
          </Text>
        </View>
      </Card>
    </Pressable>
  );
});

export default function HomeScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading } = useAuth();

  const [recentBillsOpen, setRecentBillsOpen] = useState(false);
  const [expandedBillId, setExpandedBillId] = useState<string | null>(null);
  const [confirmDeleteBillId, setConfirmDeleteBillId] = useState<string | null>(null);
  const [billActionError, setBillActionError] = useState<string | null>(null);
  const [linkLoadingBillId, setLinkLoadingBillId] = useState<string | null>(null);
  const [linkFeedbackByBill, setLinkFeedbackByBill] = useState<Record<string, string>>({});

  const billsQuery = useQuery({
    queryKey: splitBillKeys.all,
    queryFn: () => listMySplitBills(20),
    enabled: Boolean(user?.id),
  });

  const goalsQuery = useQuery({
    queryKey: sharedGoalKeys.all,
    queryFn: listMySharedGoals,
    enabled: Boolean(user?.id),
  });

  const togglePaidMutation = useMutation({
    mutationKey: splitBillKeys.all,
    mutationFn: ({ participantId, isPaid }: { participantId: string; isPaid: boolean }) =>
      setSplitParticipantPaid(participantId, isPaid),
    onMutate: async ({ participantId, isPaid }) => {
      setBillActionError(null);
      await queryClient.cancelQueries({ queryKey: splitBillKeys.all });
      const previousBills = queryClient.getQueryData<SplitBillSummary[]>(splitBillKeys.all);
      queryClient.setQueryData<SplitBillSummary[]>(splitBillKeys.all, (current) =>
        applyOptimisticParticipantPaid(current, participantId, isPaid),
      );
      return { previousBills };
    },
    onError: (err: Error, _variables, context) => {
      if (context?.previousBills) {
        queryClient.setQueryData(splitBillKeys.all, context.previousBills);
      }
      setBillActionError(err.message);
      triggerNotificationHaptic('error');
    },
    onSuccess: () => {
      triggerNotificationHaptic('success');
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: splitBillKeys.all }) <= 1) {
        void queryClient.invalidateQueries({ queryKey: splitBillKeys.all });
      }
    },
  });

  const deleteBillMutation = useMutation({
    mutationKey: splitBillKeys.all,
    mutationFn: (billId: string) => deleteSplitBill(billId),
    onMutate: async (billId) => {
      setBillActionError(null);
      await queryClient.cancelQueries({ queryKey: splitBillKeys.all });
      const previousBills = queryClient.getQueryData<SplitBillSummary[]>(splitBillKeys.all);
      queryClient.setQueryData<SplitBillSummary[]>(splitBillKeys.all, (current) =>
        applyOptimisticDeleteBill(current, billId),
      );
      setConfirmDeleteBillId(null);
      setExpandedBillId((prev) => (prev === billId ? null : prev));
      return { previousBills };
    },
    onError: (err: Error, _billId, context) => {
      if (context?.previousBills) {
        queryClient.setQueryData(splitBillKeys.all, context.previousBills);
      }
      setBillActionError(err.message);
      triggerNotificationHaptic('error');
    },
    onSuccess: () => {
      triggerNotificationHaptic('success');
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: splitBillKeys.all }) <= 1) {
        void queryClient.invalidateQueries({ queryKey: splitBillKeys.all });
      }
    },
  });

  const bills = useMemo(() => billsQuery.data ?? [], [billsQuery.data]);
  const recentBills = useMemo(() => bills.slice(0, MAX_HOME_BILLS), [bills]);
  const pendingSummary = useMemo(
    () => computePendingToCollect(bills, user?.id),
    [bills, user?.id],
  );

  const goals = goalsQuery.data ?? [];
  const visibleGoals = pickHomeGoals(goals);
  const heroGoal = visibleGoals[0] ?? null;
  const secondaryGoals = visibleGoals.slice(1);

  // Keep Active Shared Goals hero card Lemon Lime whenever one exists.
  const goalTakesLime = Boolean(heroGoal);
  const pendingTakesLime = !goalTakesLime && bills.length > 0 && pendingSummary.total > 0n;

  const handleOpenBillLink = async (bill: SplitBillSummary) => {
    setBillActionError(null);
    setLinkLoadingBillId(bill.id);
    try {
      const link = await getBillShareLink(bill.id);
      if (!link.share_enabled) {
        setLinkFeedbackByBill((prev) => ({
          ...prev,
          [bill.id]: 'Sharing is disabled for this bill.',
        }));
        return;
      }
      router.push(`/bill/${link.share_token}`);
    } catch (err) {
      setBillActionError(err instanceof Error ? err.message : 'Could not open bill link.');
      triggerNotificationHaptic('error');
    } finally {
      setLinkLoadingBillId(null);
    }
  };

  const handleShareBillLink = async (bill: SplitBillSummary) => {
    setBillActionError(null);
    setLinkLoadingBillId(bill.id);
    try {
      const link = await getBillShareLink(bill.id);
      if (!link.share_enabled) {
        setLinkFeedbackByBill((prev) => ({
          ...prev,
          [bill.id]: 'Sharing is disabled for this bill.',
        }));
        return;
      }
      const url = buildPublicBillUrl(link.share_token);
      const outcome = await shareOrCopyUrl(url, bill.title);
      if (outcome === 'copied') {
        triggerNotificationHaptic('success');
        setLinkFeedbackByBill((prev) => ({ ...prev, [bill.id]: 'Share link copied.' }));
      }
    } catch (err) {
      setBillActionError(err instanceof Error ? err.message : 'Could not load share link.');
      triggerNotificationHaptic('error');
    } finally {
      setLinkLoadingBillId(null);
    }
  };

  const billsLoading = authLoading || (Boolean(user?.id) && billsQuery.isLoading);
  const goalsLoading = authLoading || (Boolean(user?.id) && goalsQuery.isLoading);
  const deletingBillId = deleteBillMutation.isPending
    ? (deleteBillMutation.variables ?? null)
    : null;

  return (
    <ScreenContainer>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            Home
          </Text>
          <Text className="font-display text-[13px] leading-[18px] text-ink-secondary">
            saveyourupiah
          </Text>
        </View>

        <FadeInEntrance delay={0}>
          {billsLoading ? (
            <LoadingSkeleton rows={1} />
          ) : user && billsQuery.isError ? (
            <ErrorStateCard
              message="Unable to load your split bills."
              retryLabel="Retry Sync"
              onRetry={() => void billsQuery.refetch()}
            />
          ) : user && bills.length > 0 ? (
            <PendingToCollectCard
              total={pendingSummary.total}
              unpaidPeopleCount={pendingSummary.unpaidPeopleCount}
              unpaidBillCount={pendingSummary.unpaidBillCount}
              billCount={bills.length}
              useLimeFocal={pendingTakesLime}
              onScanPress={() => router.push('/scan/receipt')}
            />
          ) : (
            <EmptyStateCard
              title="No split bills yet"
              description={
                user
                  ? 'Tap Scan below to split your first receipt.'
                  : 'Quick split works without an account. Sign in to sync bills and goals.'
              }
              primaryActionLabel="Scan Receipt"
              primaryVariant={goalTakesLime ? 'white' : 'lime'}
              onPrimaryAction={() => router.push('/scan/receipt')}
            />
          )}
        </FadeInEntrance>

        {user && recentBills.length > 0 ? (
          <FadeInEntrance delay={45}>
            <View className="overflow-hidden rounded-card border border-border-subtle bg-surface">
              <Pressable
                onPress={() => {
                  triggerSelectionHaptic();
                  setRecentBillsOpen((prev) => !prev);
                  if (recentBillsOpen) {
                    setExpandedBillId(null);
                    setConfirmDeleteBillId(null);
                  }
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: recentBillsOpen }}
                accessibilityLabel={`Recent Split Bills, ${bills.length} ${
                  bills.length === 1 ? 'bill' : 'bills'
                }`}
                className="min-h-[56px] flex-row items-center justify-between gap-3 px-4 py-3.5 active:bg-surface-secondary"
              >
                <View className="flex-1 gap-0.5">
                  <Text className="font-display text-[16px] leading-[22px] tracking-[-0.16px] text-ink-primary">
                    Recent Split Bills
                  </Text>
                  <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                    {bills.length} {bills.length === 1 ? 'bill' : 'bills'}
                  </Text>
                </View>
                <View className="flex-row items-center gap-2">
                  {!recentBillsOpen ? (
                    <StatusPill
                      label={
                        pendingSummary.unpaidBillCount > 0
                          ? `${pendingSummary.unpaidBillCount} open`
                          : 'All paid'
                      }
                      tone={pendingSummary.unpaidBillCount > 0 ? 'sky' : 'darkSky'}
                    />
                  ) : null}
                  {recentBillsOpen ? (
                    <ChevronUp
                      size={18}
                      color={DARK_FOREST_COLORS.text.secondary}
                      strokeWidth={ICON_STROKE_WIDTH}
                    />
                  ) : (
                    <ChevronDown
                      size={18}
                      color={DARK_FOREST_COLORS.text.secondary}
                      strokeWidth={ICON_STROKE_WIDTH}
                    />
                  )}
                </View>
              </Pressable>

              <AnimatedAccordion expanded={recentBillsOpen}>
                <View className="gap-2.5 border-t border-border-subtle p-3">
                  {billActionError ? (
                    <Text className="px-1 text-[13px] font-normal leading-[18px] text-status-error">
                      {billActionError}
                    </Text>
                  ) : null}
                  {recentBills.map((bill) => (
                    <RecentSplitBillCard
                      key={bill.id}
                      bill={bill}
                      currentUserId={user.id}
                      parentOpen={recentBillsOpen}
                      expanded={expandedBillId === bill.id}
                      onToggleExpand={() => {
                        triggerSelectionHaptic();
                        setConfirmDeleteBillId(null);
                        setExpandedBillId((prev) => (prev === bill.id ? null : bill.id));
                      }}
                      onToggleParticipantPaid={(participantId, isPaid) => {
                        triggerSelectionHaptic();
                        togglePaidMutation.mutate({ participantId, isPaid });
                      }}
                      onOpenBillLink={() => void handleOpenBillLink(bill)}
                      onShareBillLink={() => void handleShareBillLink(bill)}
                      linkLoading={linkLoadingBillId === bill.id}
                      linkFeedback={linkFeedbackByBill[bill.id] ?? null}
                      confirmingDelete={confirmDeleteBillId === bill.id}
                      onStartDelete={() => {
                        triggerSelectionHaptic();
                        setBillActionError(null);
                        setConfirmDeleteBillId(bill.id);
                      }}
                      onCancelDelete={() => {
                        triggerSelectionHaptic();
                        setConfirmDeleteBillId(null);
                      }}
                      onConfirmDelete={() => deleteBillMutation.mutate(bill.id)}
                      deleting={deletingBillId === bill.id}
                    />
                  ))}
                </View>
              </AnimatedAccordion>
            </View>
          </FadeInEntrance>
        ) : null}

        <FadeInEntrance delay={80} className="gap-3">
          <View className="flex-row items-center justify-between gap-2">
            <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
              Active Shared Goals{goals.length > 0 ? ` (${goals.length})` : ''}
            </Text>
            {goals.length > 0 ? (
              <Pressable
                onPress={() => router.push('/(tabs)/goals')}
                accessibilityRole="button"
                accessibilityLabel="View all shared goals"
                className="min-h-[44px] flex-row items-center justify-center gap-0.5 px-1"
              >
                <Text className="text-[13px] font-semibold text-accent-sky">View all</Text>
                <ChevronRight
                  size={15}
                  color={DARK_FOREST_COLORS.accent.sky}
                  strokeWidth={ICON_STROKE_WIDTH}
                />
              </Pressable>
            ) : null}
          </View>

          {goalsLoading ? (
            <LoadingSkeleton rows={2} />
          ) : user && goalsQuery.isError ? (
            <ErrorStateCard
              message="Unable to sync active shared goals."
              retryLabel="Retry Sync"
              onRetry={() => void goalsQuery.refetch()}
            />
          ) : !heroGoal ? (
            <Card variant="secondary" className="gap-3.5">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                No active shared goals yet. Start a Treasurer pot or track personal savings with
                your circle.
              </Text>
              <Button
                label="Open Shared Goals"
                variant="white"
                onPress={() => router.push('/(tabs)/goals')}
                fullWidth
              />
            </Card>
          ) : (
            <View className="gap-3">
              <HomeHeroGoalCard
                goal={heroGoal}
                useLimeFocal={goalTakesLime}
                onPress={() => router.push(`/goals/${heroGoal.id}`)}
              />
              {secondaryGoals.map((goal) => (
                <HomeSecondaryGoalCard
                  key={goal.id}
                  goal={goal}
                  onPress={() => router.push(`/goals/${goal.id}`)}
                />
              ))}
            </View>
          )}
        </FadeInEntrance>
      </View>
    </ScreenContainer>
  );
}
