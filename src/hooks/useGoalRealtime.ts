import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { sharedGoalKeys } from '@/lib/api/sharedGoals';
import { supabase } from '@/lib/supabase';

/**
 * Subscribes to Supabase Realtime postgres_changes for a single Shared Goal.
 * Never mutates balances or totals optimistically — invalidates TanStack Query
 * keys on change events and on reconnect so `get_goal_summary` refetches as the
 * authoritative source of truth.
 */
export function useGoalRealtime(goalId: string | undefined, enabled = true): void {
  const queryClient = useQueryClient();
  const hasSubscribedRef = useRef(false);
  const needsRefetchOnReconnectRef = useRef(false);

  useEffect(() => {
    if (!enabled || !goalId) {
      return;
    }

    hasSubscribedRef.current = false;
    needsRefetchOnReconnectRef.current = false;

    const invalidateGoal = () => {
      void queryClient.invalidateQueries({ queryKey: sharedGoalKeys.detail(goalId) });
      void queryClient.invalidateQueries({ queryKey: sharedGoalKeys.all });
    };

    const channel = supabase
      .channel(`shared-goal:${goalId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'goal_contributions',
          filter: `goal_id=eq.${goalId}`,
        },
        invalidateGoal,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'shared_goals',
          filter: `id=eq.${goalId}`,
        },
        invalidateGoal,
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'goal_members',
          filter: `goal_id=eq.${goalId}`,
        },
        invalidateGoal,
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (hasSubscribedRef.current || needsRefetchOnReconnectRef.current) {
            invalidateGoal();
          }
          hasSubscribedRef.current = true;
          needsRefetchOnReconnectRef.current = false;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          if (hasSubscribedRef.current) {
            needsRefetchOnReconnectRef.current = true;
          }
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [enabled, goalId, queryClient]);
}
