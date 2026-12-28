import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { sharedGoalKeys } from '@/lib/api/sharedGoals';
import { supabase } from '@/lib/supabase';

let channelInstanceCounter = 0;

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

    let isActive = true;
    hasSubscribedRef.current = false;
    needsRefetchOnReconnectRef.current = false;

    const invalidateGoal = () => {
      if (!isActive) {
        return;
      }
      void queryClient.invalidateQueries({ queryKey: sharedGoalKeys.detail(goalId) });
      void queryClient.invalidateQueries({ queryKey: sharedGoalKeys.all });
    };

    // Unique topic per mount avoids Supabase's cached-channel collision when a
    // screen remounts before async removeChannel() finishes (Strict Mode, Fast
    // Refresh, or rapid navigation between Goal Detail and Transfer Proof).
    channelInstanceCounter += 1;
    const channel = supabase
      .channel(`shared-goal:${goalId}:${channelInstanceCounter}`)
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
        if (!isActive) {
          return;
        }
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
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, [enabled, goalId, queryClient]);
}
