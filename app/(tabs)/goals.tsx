import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ChevronDown, ChevronRight, ChevronUp, Plus, Users } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CurrencyText } from '@/components/ui/CurrencyText';
import {
  AnimatedAccordion,
  AnimatedProgressBar,
  FadeInEntrance,
} from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard, ErrorStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/hooks/useAuth';
import {
  joinGoalByInviteCode,
  listMySharedGoals,
  SharedGoalError,
  sharedGoalKeys,
  type SharedGoalListItem,
} from '@/lib/api/sharedGoals';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { triggerNotificationHaptic, triggerSelectionHaptic } from '@/utils/haptics';

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function formatDeadline(isoDate: string): string {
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

function getJoinErrorMessage(err: unknown): string {
  if (err instanceof SharedGoalError) {
    switch (err.code) {
      case 'INVITE_INVALID':
        return 'Invite code is invalid, revoked, or belongs to an inactive goal.';
      case 'ALREADY_MEMBER':
        return 'You are already an active member of this shared goal.';
      case 'RATE_LIMITED':
        return 'Too many invite attempts. Please wait a minute and try again.';
      case 'GOAL_MEMBER_LIMIT_REACHED':
        return 'This shared goal has reached its member limit.';
      default:
        return err.message;
    }
  }
  return err instanceof Error ? err.message : 'Could not join goal. Please try again.';
}

function GoalCard({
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
                tone={goal.is_treasurer && goal.pending_count > 0 ? 'darkSky' : goal.mode === 'treasurer' ? 'sky' : 'darkSky'}
              />
              {goal.is_treasurer && goal.pending_count > 0 ? (
                <StatusPill
                  label={`${goal.pending_count} to review`}
                  tone="sky"
                />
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
            <CurrencyText amount={goal.confirmed_total} size="title" tone="light" />
            <Text className="tabular-nums text-[12px] font-semibold leading-[16px] text-accent-sky">
              {progress}%
            </Text>
          </View>
          <View className="flex-row items-center gap-1">
            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
              of
            </Text>
            <CurrencyText amount={goal.target_amount} size="meta" tone="muted" />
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
          {goal.deadline ? (
            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
              Due {formatDeadline(goal.deadline)}
            </Text>
          ) : (
            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
              No deadline
            </Text>
          )}
        </View>
      </Card>
    </Pressable>
  );
}

function AuthenticatedGoals() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [joinExpanded, setJoinExpanded] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const goalsQuery = useQuery({
    queryKey: sharedGoalKeys.all,
    queryFn: listMySharedGoals,
  });

  const joinMutation = useMutation({
    mutationFn: (code: string) => joinGoalByInviteCode(code),
    onSuccess: async (res) => {
      triggerNotificationHaptic('success');
      setJoinError(null);
      setInviteCode('');
      setJoinExpanded(false);
      await queryClient.invalidateQueries({ queryKey: sharedGoalKeys.all });
      router.push(`/goals/${res.goal_id}`);
    },
    onError: (err) => {
      triggerNotificationHaptic('error');
      setJoinError(getJoinErrorMessage(err));
    },
  });

  const handleJoinSubmit = () => {
    const trimmed = inviteCode.trim();
    if (!trimmed) {
      triggerNotificationHaptic('error');
      setJoinError('Enter an invite code to join a shared goal.');
      return;
    }
    setJoinError(null);
    joinMutation.mutate(trimmed);
  };

  const goals = goalsQuery.data ?? [];

  return (
    <View className="gap-6">
      <Button
        label="Create Shared Goal"
        variant="lime"
        fullWidth
        icon={
          <Plus
            size={18}
            color={DARK_FOREST_COLORS.text.onLime}
            strokeWidth={ICON_STROKE_WIDTH}
          />
        }
        onPress={() => router.push('/goals/new')}
      />

      <Card variant="secondary">
        <Pressable
          onPress={() => {
            triggerSelectionHaptic();
            setJoinExpanded((prev) => !prev);
            setJoinError(null);
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: joinExpanded }}
          accessibilityLabel="Toggle Join by Invite Code"
          className="min-h-[44px] flex-row items-center justify-between"
        >
          <View className="flex-1 gap-0.5">
            <Text className="font-display text-[15px] leading-[20px] text-ink-primary">
              Join by Invite Code
            </Text>
            <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
              Enter a code shared by a goal admin
            </Text>
          </View>
          {joinExpanded ? (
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
        </Pressable>

        <AnimatedAccordion expanded={joinExpanded}>
          <View className="pt-3">
            <View className="gap-3 border-t border-border-subtle pt-3">
              <View className="flex-row gap-2">
                <TextInput
                  value={inviteCode}
                  onChangeText={setInviteCode}
                  onSubmitEditing={handleJoinSubmit}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="Paste invite code"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  accessibilityLabel="Invite code"
                  className="min-h-[48px] flex-1 rounded-input border border-border-subtle bg-canvas px-3.5 text-[15px] text-ink-primary"
                />
                <Button
                  label={joinMutation.isPending ? 'Joining...' : 'Join'}
                  variant="sky"
                  size="compact"
                  disabled={joinMutation.isPending}
                  onPress={handleJoinSubmit}
                />
              </View>
              {joinError ? (
                <Text className="text-[13px] font-normal leading-[18px] text-status-error">
                  {joinError}
                </Text>
              ) : null}
            </View>
          </View>
        </AnimatedAccordion>
      </Card>

      {goalsQuery.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : goalsQuery.isError ? (
        <ErrorStateCard
          message="Unable to sync goal progress."
          retryLabel="Retry Sync"
          onRetry={() => void goalsQuery.refetch()}
        />
      ) : goals.length === 0 ? (
        <EmptyStateCard
          title="No shared goals yet"
          description="No shared goals yet. Start a Treasurer pot or a self-managed group goal."
          primaryActionLabel="Create Shared Goal"
          primaryVariant="white"
          onPrimaryAction={() => router.push('/goals/new')}
        />
      ) : (
        <View className="gap-3">
          <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
            Active Shared Goals ({goals.length})
          </Text>
          {goals.map((goal, index) => (
            <FadeInEntrance key={goal.id} delay={Math.min(index * 45, 160)}>
              <GoalCard
                goal={goal}
                onPress={() => router.push(`/goals/${goal.id}`)}
              />
            </FadeInEntrance>
          ))}
        </View>
      )}
    </View>
  );
}

export default function GoalsScreen() {
  const router = useRouter();
  const { user, isLoading } = useAuth();

  return (
    <ScreenContainer>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            Shared Goals
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Track group savings with zero custody of funds
          </Text>
        </View>

        {isLoading ? (
          <LoadingSkeleton rows={2} />
        ) : user ? (
          <AuthenticatedGoals />
        ) : (
          <EmptyStateCard
            title="Sign in to track shared goals"
            description="Sign in on the Profile tab to create Treasurer or Self-Managed goals, join by invite code, and sync group progress in real time."
            primaryActionLabel="Sign In on Profile"
            primaryVariant="lime"
            onPrimaryAction={() => router.push('/(tabs)/profile')}
          />
        )}
      </View>
    </ScreenContainer>
  );
}
