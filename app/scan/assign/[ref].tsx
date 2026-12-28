import React, { useMemo, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, Minus, Plus } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CurrencyText } from '@/components/ui/CurrencyText';
import { InitialAvatar } from '@/components/ui/InitialAvatar';
import { FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useSplitDraftStore, type DraftItem } from '@/store/useSplitDraftStore';
import { DARK_FOREST_COLORS } from '@/theme/tokens';
import { formatRupiah } from '@/utils/currency';
import { triggerSelectionHaptic } from '@/utils/haptics';

const POP_SPRING = {
  damping: 12,
  stiffness: 320,
  mass: 0.75,
} as const;

const ICON_SPIN_SPRING = {
  damping: 18,
  stiffness: 340,
  mass: 0.65,
} as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return (parts[0] ?? '?').slice(0, 2);
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`;
}

function formatBigIntRupiah(amount: bigint): string {
  return formatRupiah(Number(amount));
}

function parseWeightInt(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}

function getClaimedQuantity(item: DraftItem): number {
  return Object.values(item.assignments).reduce((sum, w) => sum + parseWeightInt(w), 0);
}

interface AssignItemRowProps {
  item: DraftItem;
  participantRef: string;
  participantName: string;
  participantNameMap: Map<string, string>;
  onToggle: (itemRef: string, participantRef: string) => void;
  onSetWeight: (itemRef: string, participantRef: string, weight: number) => void;
}

function AssignItemRow({
  item,
  participantRef,
  participantName,
  participantNameMap,
  onToggle,
  onSetWeight,
}: AssignItemRowProps) {
  const reducedMotion = useReducedMotion();
  const badgeScale = useSharedValue(1);
  const plusBtnScale = useSharedValue(1);
  const plusIconRotation = useSharedValue(0);
  const plusTurnsRef = useRef(0);
  const minusBtnScale = useSharedValue(1);
  const toggleIconScale = useSharedValue(1);
  const toggleIconRotation = useSharedValue(0);

  const badgeAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: badgeScale.value }],
  }));

  const plusBtnAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: plusBtnScale.value }],
  }));

  const plusIconAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${plusIconRotation.value}deg` }],
  }));

  const minusBtnAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: minusBtnScale.value }],
  }));

  const toggleIconAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: toggleIconScale.value }, { rotate: `${toggleIconRotation.value}deg` }],
  }));

  const triggerBadgePop = () => {
    triggerSelectionHaptic();
    if (reducedMotion) {
      badgeScale.set(1);
      return;
    }
    badgeScale.set(
      withSequence(withTiming(1.16, { duration: 75 }), withSpring(1, POP_SPRING)),
    );
  };

  const triggerPlusAnimation = () => {
    if (reducedMotion) {
      plusBtnScale.set(1);
      plusIconRotation.set(0);
      return;
    }
    plusBtnScale.set(
      withSequence(withTiming(1.12, { duration: 70 }), withSpring(1, POP_SPRING)),
    );
    plusTurnsRef.current += 1;
    plusIconRotation.set(withSpring(plusTurnsRef.current * 90, ICON_SPIN_SPRING));
  };

  const triggerMinusAnimation = () => {
    if (reducedMotion) {
      minusBtnScale.set(1);
      return;
    }
    minusBtnScale.set(
      withSequence(withTiming(0.88, { duration: 60 }), withSpring(1, POP_SPRING)),
    );
  };

  const triggerToggleIconAnimation = (willBeAdded: boolean) => {
    if (reducedMotion) {
      toggleIconScale.set(1);
      toggleIconRotation.set(0);
      return;
    }
    toggleIconScale.set(
      withSequence(withTiming(0.55, { duration: 55 }), withSpring(1, POP_SPRING)),
    );
    toggleIconRotation.set(willBeAdded ? -45 : 45);
    toggleIconRotation.set(withSpring(0, ICON_SPIN_SPRING));
  };

  const lineTotal = BigInt(item.unitPrice || '0') * BigInt(item.quantity);
  const myQty = parseWeightInt(item.assignments[participantRef]);
  const totalClaimed = getClaimedQuantity(item);
  const remainingQty = Math.max(0, item.quantity - totalClaimed);

  const othersSummary = Object.entries(item.assignments)
    .filter(([pRef]) => pRef !== participantRef)
    .map(([pRef, w]) => {
      const name = participantNameMap.get(pRef) ?? 'Guest';
      const qty = parseWeightInt(w);
      return item.quantity > 1 ? `${name} ×${qty}` : name;
    })
    .join(', ');

  return (
    <View className="flex-row items-center justify-between gap-3 border-b border-border-subtle pb-3 last:border-b-0 last:pb-0">
      <View className="flex-1 gap-0.5">
        <Text className="text-[15px] font-medium leading-[20px] text-ink-primary">
          {item.quantity > 1 ? `${item.quantity}× ` : ''}
          {item.name}
        </Text>
        <View className="flex-row flex-wrap items-center gap-1.5">
          <CurrencyText amount={lineTotal} size="meta" tone="muted" />
          {item.quantity > 1 ? (
            <Text className="text-[12px] text-ink-secondary">
              ({formatBigIntRupiah(BigInt(item.unitPrice || '0'))}/ea)
            </Text>
          ) : null}
        </View>
        {item.quantity > 1 ? (
          <Text
            className={`text-[12px] ${
              remainingQty > 0 ? 'text-accent-sky' : 'text-ink-secondary'
            }`}
          >
            {remainingQty > 0 ? `${remainingQty} of ${item.quantity} left` : 'All assigned'}
            {othersSummary ? ` · Also: ${othersSummary}` : ''}
          </Text>
        ) : othersSummary ? (
          <Text className="text-[12px] text-accent-sky">
            {myQty > 0 ? `Shared with ${othersSummary}` : `Also selected by ${othersSummary}`}
          </Text>
        ) : null}
      </View>

      {item.quantity > 1 ? (
        <View className="flex-row items-center gap-1.5">
          <Animated.View style={minusBtnAnimatedStyle}>
            <Pressable
              onPressIn={() => {
                if (!reducedMotion && myQty > 0) {
                  minusBtnScale.set(withTiming(0.88, { duration: 60 }));
                }
              }}
              onPressOut={() => {
                if (!reducedMotion) {
                  minusBtnScale.set(withSpring(1, POP_SPRING));
                }
              }}
              onPress={() => {
                triggerBadgePop();
                triggerMinusAnimation();
                onSetWeight(item.ref, participantRef, Math.max(0, myQty - 1));
              }}
              disabled={myQty <= 0}
              accessibilityRole="button"
              accessibilityLabel={`Decrease ${item.name} for ${participantName}`}
              className={`h-11 w-11 items-center justify-center rounded-pill border border-border-subtle bg-canvas ${
                myQty <= 0 ? 'opacity-40' : ''
              }`}
            >
              <Minus size={16} color={DARK_FOREST_COLORS.text.primary} />
            </Pressable>
          </Animated.View>
          <Animated.View
            style={badgeAnimatedStyle}
            className={`min-w-[34px] items-center justify-center rounded-pill border px-2 py-1 ${
              myQty > 0
                ? 'border-accent-lime bg-surface-secondary'
                : 'border-border-subtle bg-canvas'
            }`}
          >
            <Text
              className={`text-center font-numeric-semibold text-[15px] ${
                myQty > 0 ? 'text-accent-lime' : 'text-ink-primary'
              }`}
            >
              {myQty}
            </Text>
          </Animated.View>
          <Animated.View style={plusBtnAnimatedStyle}>
            <Pressable
              onPressIn={() => {
                if (!reducedMotion && remainingQty > 0) {
                  plusBtnScale.set(withTiming(0.86, { duration: 60 }));
                }
              }}
              onPressOut={() => {
                if (!reducedMotion) {
                  plusBtnScale.set(withSpring(1, POP_SPRING));
                }
              }}
              onPress={() => {
                triggerBadgePop();
                triggerPlusAnimation();
                onSetWeight(item.ref, participantRef, myQty + 1);
              }}
              disabled={remainingQty <= 0}
              accessibilityRole="button"
              accessibilityLabel={`Increase ${item.name} for ${participantName}`}
              className={`h-11 w-11 items-center justify-center rounded-pill ${
                remainingQty <= 0
                  ? 'border border-border-subtle bg-canvas opacity-40'
                  : 'bg-accent-lime'
              }`}
            >
              <Animated.View style={plusIconAnimatedStyle}>
                <Plus
                  size={16}
                  color={
                    remainingQty <= 0
                      ? DARK_FOREST_COLORS.text.secondary
                      : DARK_FOREST_COLORS.text.onLime
                  }
                />
              </Animated.View>
            </Pressable>
          </Animated.View>
        </View>
      ) : (
        <Animated.View style={badgeAnimatedStyle}>
          <Pressable
            onPressIn={() => {
              if (!reducedMotion) {
                badgeScale.set(withTiming(0.94, { duration: 60 }));
              }
            }}
            onPressOut={() => {
              if (!reducedMotion) {
                badgeScale.set(withSpring(1, POP_SPRING));
              }
            }}
            onPress={() => {
              const willBeAdded = myQty <= 0;
              triggerBadgePop();
              triggerToggleIconAnimation(willBeAdded);
              onToggle(item.ref, participantRef);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: myQty > 0 }}
            accessibilityLabel={`${myQty > 0 ? 'Remove' : 'Add'} ${item.name} for ${participantName}`}
            className={`min-h-[44px] flex-row items-center justify-center rounded-pill px-4 ${
              myQty > 0 ? 'bg-accent-lime' : 'border border-border-subtle bg-canvas'
            }`}
          >
            {myQty > 0 ? (
              <>
                <Animated.View style={toggleIconAnimatedStyle}>
                  <Check size={14} color={DARK_FOREST_COLORS.text.onLime} />
                </Animated.View>
                <Text className="ml-1 text-[13px] font-semibold text-ink-on-lime">Added</Text>
              </>
            ) : (
              <>
                <Animated.View style={toggleIconAnimatedStyle}>
                  <Plus size={14} color={DARK_FOREST_COLORS.text.primary} />
                </Animated.View>
                <Text className="ml-1 text-[13px] font-semibold text-ink-primary">Add</Text>
              </>
            )}
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

export default function AssignParticipantOrdersScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ ref?: string | string[] }>();
  const participantRef = Array.isArray(params.ref) ? params.ref[0] : params.ref;

  const participants = useSplitDraftStore((s) => s.participants);
  const items = useSplitDraftStore((s) => s.items);
  const toggleItemAssignment = useSplitDraftStore((s) => s.toggleItemAssignment);
  const setItemAssignmentWeight = useSplitDraftStore((s) => s.setItemAssignmentWeight);

  const participant = participants.find((p) => p.ref === participantRef) ?? null;

  const participantNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of participants) {
      map.set(p.ref, p.displayName);
    }
    return map;
  }, [participants]);

  const selectedCount = useMemo(() => {
    if (!participant) return 0;
    return items.reduce((sum, item) => sum + parseWeightInt(item.assignments[participant.ref]), 0);
  }, [items, participant]);

  const assignedSubtotal = useMemo(() => {
    if (!participant) return 0n;
    let total = 0n;
    for (const item of items) {
      const myQty = parseWeightInt(item.assignments[participant.ref]);
      if (myQty <= 0) continue;
      const unitPrice = /^\d+$/.test(item.unitPrice) ? BigInt(item.unitPrice) : 0n;
      const lineTotal = unitPrice * BigInt(item.quantity);
      const totalClaimed = getClaimedQuantity(item);
      if (item.quantity > 1 && totalClaimed <= item.quantity) {
        total += unitPrice * BigInt(myQty);
      } else if (totalClaimed > 0) {
        total += (lineTotal * BigInt(myQty)) / BigInt(totalClaimed);
      }
    }
    return total;
  }, [items, participant]);

  if (!participant) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <View className="gap-4 pt-4">
          <Card variant="surface" className="gap-3">
            <Text className="text-[18px] font-medium text-ink-primary">Participant not found</Text>
          </Card>
          <Button label="Back to Bill" variant="lime" fullWidth onPress={() => router.back()} />
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <View className="gap-5">
        <FadeInEntrance delay={0} className="gap-3">
          <View className="flex-row items-center gap-3">
            <InitialAvatar initials={getInitials(participant.displayName)} size={40} selected />
            <View className="flex-1">
              <Text
                className="font-display-bold text-[24px] leading-[30px] tracking-[-0.48px] text-ink-primary"
                numberOfLines={1}
              >
                {participant.displayName}
              </Text>
              <Text className="text-[13px] text-ink-secondary">{selectedCount} selected</Text>
            </View>
          </View>

          <Card variant="secondary" className="flex-row items-center justify-between gap-3">
            <Text className="text-[12px] font-semibold uppercase tracking-[0.44px] text-ink-secondary">
              Assigned Subtotal
            </Text>
            <CurrencyText amount={assignedSubtotal} size="title" tone="lime" animated />
          </Card>
        </FadeInEntrance>

        <FadeInEntrance delay={60}>
          <Card variant="surface" className="gap-3">
            {items.length === 0 ? (
              <Text className="text-[13px] text-ink-secondary">No items on this receipt.</Text>
            ) : (
              items.map((item) => (
                <AssignItemRow
                  key={item.ref}
                  item={item}
                  participantRef={participant.ref}
                  participantName={participant.displayName}
                  participantNameMap={participantNameMap}
                  onToggle={toggleItemAssignment}
                  onSetWeight={setItemAssignmentWeight}
                />
              ))
            )}
          </Card>
        </FadeInEntrance>

        <Button label="Done" variant="lime" fullWidth onPress={() => router.back()} />
      </View>
    </ScreenContainer>
  );
}
