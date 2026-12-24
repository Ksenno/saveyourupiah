import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, Minus, Plus } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CurrencyText } from '@/components/ui/CurrencyText';
import { InitialAvatar } from '@/components/ui/InitialAvatar';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useSplitDraftStore, type DraftItem } from '@/store/useSplitDraftStore';
import { DARK_FOREST_COLORS } from '@/theme/tokens';
import { formatRupiah } from '@/utils/currency';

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
        <View className="flex-row items-center gap-3">
          <InitialAvatar initials={getInitials(participant.displayName)} size={40} selected />
          <View className="flex-1">
            <Text className="font-display-bold text-[24px] leading-[30px] tracking-[-0.48px] text-ink-primary">
              {participant.displayName}
            </Text>
            <Text className="text-[13px] text-ink-secondary">
              {selectedCount} selected
            </Text>
          </View>
        </View>

        <Card variant="surface" className="gap-3">
          {items.length === 0 ? (
            <Text className="text-[13px] text-ink-secondary">
              No items on this receipt.
            </Text>
          ) : (
            items.map((item) => {
              const lineTotal = BigInt(item.unitPrice || '0') * BigInt(item.quantity);
              const myQty = parseWeightInt(item.assignments[participant.ref]);
              const totalClaimed = getClaimedQuantity(item);
              const remainingQty = Math.max(0, item.quantity - totalClaimed);

              const othersSummary = Object.entries(item.assignments)
                .filter(([pRef]) => pRef !== participant.ref)
                .map(([pRef, w]) => {
                  const name = participantNameMap.get(pRef) ?? 'Guest';
                  const qty = parseWeightInt(w);
                  return item.quantity > 1 ? `${name} ×${qty}` : name;
                })
                .join(', ');

              return (
                <View
                  key={item.ref}
                  className="flex-row items-center justify-between gap-3 border-b border-border-subtle pb-3 last:border-b-0 last:pb-0"
                >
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
                      <Pressable
                        onPress={() =>
                          setItemAssignmentWeight(item.ref, participant.ref, Math.max(0, myQty - 1))
                        }
                        disabled={myQty <= 0}
                        accessibilityRole="button"
                        accessibilityLabel={`Decrease ${item.name} for ${participant.displayName}`}
                        className={`h-11 w-11 items-center justify-center rounded-pill border border-border-subtle bg-canvas ${
                          myQty <= 0 ? 'opacity-40' : ''
                        }`}
                      >
                        <Minus size={16} color={DARK_FOREST_COLORS.text.primary} />
                      </Pressable>
                      <Text className="min-w-[24px] text-center font-numeric-semibold text-[15px] text-ink-primary">
                        {myQty}
                      </Text>
                      <Pressable
                        onPress={() =>
                          setItemAssignmentWeight(item.ref, participant.ref, myQty + 1)
                        }
                        disabled={remainingQty <= 0}
                        accessibilityRole="button"
                        accessibilityLabel={`Increase ${item.name} for ${participant.displayName}`}
                        className={`h-11 w-11 items-center justify-center rounded-pill ${
                          remainingQty <= 0
                            ? 'border border-border-subtle bg-canvas opacity-40'
                            : 'bg-accent-lime'
                        }`}
                      >
                        <Plus
                          size={16}
                          color={
                            remainingQty <= 0
                              ? DARK_FOREST_COLORS.text.secondary
                              : DARK_FOREST_COLORS.text.onLime
                          }
                        />
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => toggleItemAssignment(item.ref, participant.ref)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: myQty > 0 }}
                      accessibilityLabel={`${myQty > 0 ? 'Remove' : 'Add'} ${item.name} for ${participant.displayName}`}
                      className={`min-h-[44px] flex-row items-center justify-center rounded-pill px-4 ${
                        myQty > 0
                          ? 'bg-accent-lime'
                          : 'border border-border-subtle bg-canvas'
                      }`}
                    >
                      {myQty > 0 ? (
                        <>
                          <Check size={14} color={DARK_FOREST_COLORS.text.onLime} />
                          <Text className="ml-1 text-[13px] font-semibold text-ink-on-lime">
                            Added
                          </Text>
                        </>
                      ) : (
                        <>
                          <Plus size={14} color={DARK_FOREST_COLORS.text.primary} />
                          <Text className="ml-1 text-[13px] font-semibold text-ink-primary">
                            Add
                          </Text>
                        </>
                      )}
                    </Pressable>
                  )}
                </View>
              );
            })
          )}
        </Card>

        <Button label="Done" variant="lime" fullWidth onPress={() => router.back()} />
      </View>
    </ScreenContainer>
  );
}
