import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CurrencyText } from '@/components/ui/CurrencyText';
import { InitialAvatar } from '@/components/ui/InitialAvatar';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusPill } from '@/components/ui/StatusPill';
import { useAuth } from '@/hooks/useAuth';
import { listMyFriends } from '@/lib/api/friends';
import {
  compressAndUploadReceipt,
  createSplitBill,
  EdgeApiError,
  scanReceipt,
  setSplitParticipantPaid,
  type CreatedSplitBillResult,
} from '@/lib/api/splitBills';
import { useSplitDraftStore, type DraftItem, type SplitMode } from '@/store/useSplitDraftStore';
import { DARK_FOREST_COLORS } from '@/theme/tokens';
import { calculateSplitBill, SplitCalculationError } from '@/utils/calculateSplitBill';
import { formatRupiah } from '@/utils/currency';

const MODES: { id: SplitMode; label: string; description: string }[] = [
  {
    id: 'proportional',
    label: 'Proportional Tax',
    description: 'Tax and service follow each person’s order total.',
  },
  {
    id: 'equal',
    label: 'Equal Split',
    description: 'Tax and service split evenly across everyone.',
  },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return (parts[0] ?? '?').slice(0, 2);
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`;
}

function formatBigIntRupiah(amount: bigint): string {
  return formatRupiah(Number(amount));
}

function parseInputDigits(text: string): string {
  const digits = text.replace(/[^\d]/g, '');
  return digits.length > 0 ? digits.replace(/^0+(?=\d)/, '') : '0';
}

function parseWeightInt(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}

function getClaimedQuantity(item: DraftItem): number {
  return Object.values(item.assignments).reduce((sum, w) => sum + parseWeightInt(w), 0);
}

export default function ScanReceiptScreen() {
  const router = useRouter();
  const { user } = useAuth();

  const title = useSplitDraftStore((s) => s.title);
  const splitMode = useSplitDraftStore((s) => s.splitMode);
  const receiptImagePath = useSplitDraftStore((s) => s.receiptImagePath);
  const taxAmount = useSplitDraftStore((s) => s.taxAmount);
  const serviceAmount = useSplitDraftStore((s) => s.serviceAmount);
  const discountAmount = useSplitDraftStore((s) => s.discountAmount);
  const publicPayoutInfoEnabled = useSplitDraftStore((s) => s.publicPayoutInfoEnabled);
  const hasEnteredReview = useSplitDraftStore((s) => s.hasEnteredReview);
  const participants = useSplitDraftStore((s) => s.participants);
  const items = useSplitDraftStore((s) => s.items);

  const setTitle = useSplitDraftStore((s) => s.setTitle);
  const setSplitMode = useSplitDraftStore((s) => s.setSplitMode);
  const setReceiptImagePath = useSplitDraftStore((s) => s.setReceiptImagePath);
  const setHasEnteredReview = useSplitDraftStore((s) => s.setHasEnteredReview);
  const setCharges = useSplitDraftStore((s) => s.setCharges);
  const setPublicPayoutInfoEnabled = useSplitDraftStore((s) => s.setPublicPayoutInfoEnabled);
  const addParticipant = useSplitDraftStore((s) => s.addParticipant);
  const removeParticipant = useSplitDraftStore((s) => s.removeParticipant);
  const addItem = useSplitDraftStore((s) => s.addItem);
  const updateItem = useSplitDraftStore((s) => s.updateItem);
  const removeItem = useSplitDraftStore((s) => s.removeItem);
  const assignAllItemsEqually = useSplitDraftStore((s) => s.assignAllItemsEqually);
  const applyScannedReceipt = useSplitDraftStore((s) => s.applyScannedReceipt);
  const resetDraft = useSplitDraftStore((s) => s.resetDraft);

  const [isEditingCharges, setIsEditingCharges] = useState(false);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [isAddingParticipantInReview, setIsAddingParticipantInReview] = useState(false);
  const [editingItemRef, setEditingItemRef] = useState<string | null>(null);

  const [personNameInput, setPersonNameInput] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemPrice, setNewItemPrice] = useState('');

  const [scanError, setScanError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedBill, setSavedBill] = useState<CreatedSplitBillResult | null>(null);
  const [paidMap, setPaidMap] = useState<Record<string, boolean>>({});
  const [togglingParticipantId, setTogglingParticipantId] = useState<string | null>(null);

  const friendsQuery = useQuery({
    queryKey: ['friends', user?.id],
    queryFn: listMyFriends,
    enabled: Boolean(user?.id),
  });

  const scanMutation = useMutation({
    mutationFn: async (localUri: string) => {
      if (!user) {
        throw new EdgeApiError('UNAUTHENTICATED', 'Sign in on Profile to scan receipts with AI.');
      }
      const uploaded = await compressAndUploadReceipt(user.id, localUri);
      setReceiptImagePath(uploaded.path);
      return scanReceipt(uploaded.path, uploaded.mimeType);
    },
    onSuccess: (receipt) => {
      applyScannedReceipt(receipt);
      setScanError(null);
      setIsEditingCharges(false);
      setIsAddingItem(false);
      setIsAddingParticipantInReview(false);
      setEditingItemRef(null);
    },
    onError: (err) => {
      const message =
        err instanceof EdgeApiError
          ? err.message
          : 'Could not read this receipt automatically. Try a clearer photo or enter items manually.';
      setScanError(message);
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!user) {
        throw new EdgeApiError('UNAUTHENTICATED', 'Please sign in to save and share this bill.');
      }
      const trimmedTitle = title.trim() || 'Shared Bill';
      if (participants.length < 2) {
        throw new Error('Add at least 2 participants to split this bill.');
      }
      if (items.length < 1) {
        throw new Error('Add at least 1 item before saving.');
      }

      const preview = calculateSplitBill({
        splitMode,
        taxAmount,
        serviceAmount,
        discountAmount,
        participants: participants.map((p, index) => ({ ref: p.ref, sortOrder: index })),
        items: items.map((item) => ({
          ref: item.ref,
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          assignments: Object.entries(item.assignments).map(([participantRef, shareWeight]) => ({
            participantRef,
            shareWeight,
          })),
        })),
      });

      return createSplitBill({
        title: trimmedTitle,
        receipt_image_path: receiptImagePath,
        split_mode: splitMode,
        amounts: {
          subtotal: preview.subtotal.toString(),
          tax: preview.taxAmount.toString(),
          service: preview.serviceAmount.toString(),
          discount: preview.discountAmount.toString(),
        },
        participants: participants.map((p) => ({
          client_ref: p.ref,
          user_id: p.userId,
          guest_name: p.userId ? null : (p.guestName ?? p.displayName),
          display_name: p.displayName,
        })),
        items: items.map((item) => ({
          client_ref: item.ref,
          name: item.name,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          assignments: Object.entries(item.assignments).map(([participant_ref, share_weight]) => ({
            participant_ref,
            share_weight,
          })),
        })),
        public_payout_info_enabled: publicPayoutInfoEnabled,
      });
    },
    onSuccess: (created) => {
      setSaveError(null);
      setSavedBill(created);
      const initialPaid: Record<string, boolean> = {};
      for (const p of created.participants) {
        initialPaid[p.participant_id] = false;
      }
      setPaidMap(initialPaid);
    },
    onError: (err) => {
      setSaveError(err instanceof Error ? err.message : 'Failed to save split bill.');
    },
  });

  const handlePickReceipt = async (source: 'camera' | 'library') => {
    setScanError(null);
    if (!user) {
      setScanError('Sign in on Profile to use AI receipt scanning, or enter manually instead.');
      return;
    }

    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setScanError('Camera permission is required to snap a receipt.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      const uri = result.canceled ? null : (result.assets[0]?.uri ?? null);
      if (uri) {
        scanMutation.mutate(uri);
      }
      return;
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setScanError('Photo library permission is required to pick a receipt.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.9,
    });
    const uri = result.canceled ? null : (result.assets[0]?.uri ?? null);
    if (uri) {
      scanMutation.mutate(uri);
    }
  };

  const handleStartManual = () => {
    setScanError(null);
    setHasEnteredReview(true);
    setIsAddingItem(true);
    setIsEditingCharges(false);
  };

  const handleResetToCapture = () => {
    resetDraft();
    setSavedBill(null);
    setPaidMap({});
    setScanError(null);
    setSaveError(null);
    setIsEditingCharges(false);
    setIsAddingItem(false);
    setIsAddingParticipantInReview(false);
    setEditingItemRef(null);
  };

  const handleAddPersonByName = () => {
    const clean = personNameInput.trim();
    if (!clean) return;
    addParticipant({
      userId: null,
      guestName: clean,
      displayName: clean,
    });
    setPersonNameInput('');
  };

  const handleAddItem = () => {
    const cleanName = newItemName.trim();
    const qty = Math.max(1, Number.parseInt(newItemQty, 10) || 1);
    const price = parseInputDigits(newItemPrice);
    if (!cleanName) return;
    addItem({
      name: cleanName,
      quantity: qty,
      unitPrice: price,
    });
    setNewItemName('');
    setNewItemQty('1');
    setNewItemPrice('');
    setIsAddingItem(false);
  };

  const handleTogglePaid = async (participantId: string) => {
    const current = Boolean(paidMap[participantId]);
    const next = !current;
    setTogglingParticipantId(participantId);
    try {
      await setSplitParticipantPaid(participantId, next);
      setPaidMap((prev) => ({ ...prev, [participantId]: next }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update payment status.';
      if (Platform.OS === 'web') {
        setSaveError(msg);
      } else {
        Alert.alert('Update failed', msg);
      }
    } finally {
      setTogglingParticipantId(null);
    }
  };

  const partialQuantityWarnings = useMemo(() => {
    const warnings: string[] = [];
    for (const item of items) {
      if (item.quantity <= 1) continue;
      const claimed = getClaimedQuantity(item);
      if (claimed > 0 && claimed < item.quantity) {
        const remaining = item.quantity - claimed;
        warnings.push(`${remaining}× ${item.name}`);
      }
    }
    return warnings;
  }, [items]);

  const unassignedCount = useMemo(() => {
    return items.filter((item) => Object.keys(item.assignments).length === 0).length;
  }, [items]);

  const previewState = useMemo(() => {
    if (participants.length === 0 || items.length === 0) {
      return { result: null, error: null as string | null };
    }
    try {
      const result = calculateSplitBill({
        splitMode,
        taxAmount,
        serviceAmount,
        discountAmount,
        participants: participants.map((p, index) => ({ ref: p.ref, sortOrder: index })),
        items: items.map((item) => ({
          ref: item.ref,
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          assignments: Object.entries(item.assignments).map(([participantRef, shareWeight]) => ({
            participantRef,
            shareWeight,
          })),
        })),
      });
      return { result, error: null as string | null };
    } catch (err) {
      const message =
        err instanceof SplitCalculationError
          ? err.message
          : 'Assign all items to calculate everyone’s share.';
      return { result: null, error: message };
    }
  }, [splitMode, taxAmount, serviceAmount, discountAmount, participants, items]);

  const participantAssignedStats = useMemo(() => {
    const map: Record<string, { itemCount: number; names: string[] }> = {};
    for (const p of participants) {
      map[p.ref] = { itemCount: 0, names: [] };
    }
    for (const item of items) {
      for (const [pRef, w] of Object.entries(item.assignments)) {
        const qty = parseWeightInt(w);
        if (qty <= 0) continue;
        const entry = map[pRef];
        if (!entry) continue;
        entry.itemCount += qty;
        entry.names.push(item.quantity > 1 ? `${qty}× ${item.name}` : item.name);
      }
    }
    return map;
  }, [participants, items]);

  const subtotalFromItems = useMemo(() => {
    return items.reduce(
      (acc, item) => acc + BigInt(item.unitPrice || '0') * BigInt(item.quantity),
      0n,
    );
  }, [items]);

  const previewTotalByRef = useMemo(() => {
    const map = new Map<string, bigint>();
    if (!previewState.result) return map;
    for (const row of previewState.result.participants) {
      map.set(row.ref, row.calculatedTotal);
    }
    return map;
  }, [previewState.result]);

  const activeMode = MODES.find((m) => m.id === splitMode) ?? MODES[0];
  const acceptedFriends = friendsQuery.data?.accepted ?? [];
  const availableFriends = acceptedFriends.filter(
    (friend) => !participants.some((p) => p.userId === friend.user_id),
  );
  const hasTax = BigInt(taxAmount || '0') > 0n;
  const hasService = BigInt(serviceAmount || '0') > 0n;
  const hasDiscount = BigInt(discountAmount || '0') > 0n;

  // Step 3: Saved & Shareable Link View
  if (savedBill) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <View className="gap-5">
          <View className="gap-2">
            <StatusPill label="Saved & Ready to Share" tone="sky" />
            <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
              {title.trim() || 'Shared Bill'}
            </Text>
            <View className="flex-row items-baseline gap-1.5">
              <Text className="text-[13px] text-ink-secondary">Total:</Text>
              <CurrencyText amount={savedBill.grand_total} size="row" tone="light" />
            </View>
          </View>

          <Card variant="focalLime" className="gap-2">
            <Text className="font-display text-[12px] uppercase tracking-[0.6px] text-ink-on-lime">
              Shareable Bill Link
            </Text>
            <Text className="text-[14px] font-medium leading-[20px] text-ink-on-lime" selectable>
              {savedBill.share_url}
            </Text>
            <Text className="text-[12px] leading-[16px] text-ink-on-lime opacity-80">
              Friends transfer directly outside the app.
            </Text>
          </Card>

          <Card variant="surface" className="gap-3">
            <Text className="font-display text-[16px] text-ink-primary">
              Participant Payment Status
            </Text>
            {savedBill.participants.map((p) => {
              const isPaid = Boolean(paidMap[p.participant_id]);
              const isBusy = togglingParticipantId === p.participant_id;
              return (
                <View
                  key={p.participant_id}
                  className="flex-row items-center justify-between border-b border-border-subtle py-2.5 last:border-b-0"
                >
                  <View className="flex-1 flex-row items-center gap-3 pr-2">
                    <InitialAvatar initials={getInitials(p.display_name)} size={36} />
                    <View className="flex-1">
                      <Text
                        className="text-[15px] font-medium leading-[20px] text-ink-primary"
                        numberOfLines={1}
                      >
                        {p.display_name}
                      </Text>
                      <CurrencyText amount={p.calculated_total} size="meta" tone="muted" />
                    </View>
                  </View>
                  <Pressable
                    onPress={() => handleTogglePaid(p.participant_id)}
                    disabled={isBusy}
                    accessibilityRole="button"
                    accessibilityLabel={`Mark ${p.display_name} as ${isPaid ? 'unpaid' : 'paid'}`}
                    className={`min-h-[44px] flex-row items-center justify-center rounded-pill px-4 ${
                      isPaid ? 'bg-accent-lime' : 'border border-border-subtle bg-canvas'
                    }`}
                  >
                    {isBusy ? (
                      <ActivityIndicator
                        size="small"
                        color={
                          isPaid ? DARK_FOREST_COLORS.text.onLime : DARK_FOREST_COLORS.text.primary
                        }
                      />
                    ) : (
                      <>
                        {isPaid ? <Check size={14} color={DARK_FOREST_COLORS.text.onLime} /> : null}
                        <Text
                          className={`ml-1 text-[13px] font-semibold ${
                            isPaid ? 'text-ink-on-lime' : 'text-ink-primary'
                          }`}
                        >
                          {isPaid ? 'Paid' : 'Mark Paid'}
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>
              );
            })}
          </Card>

          {saveError ? (
            <Card variant="secondary" className="border-status-error">
              <Text className="text-[13px] text-status-error">{saveError}</Text>
            </Card>
          ) : null}

          <View className="gap-3">
            <Button
              label="Open Public Bill Preview"
              variant="lime"
              fullWidth
              onPress={() => router.push(`/bill/${savedBill.share_token}`)}
            />
            <Button
              label="Start New Split"
              variant="forest"
              fullWidth
              onPress={handleResetToCapture}
            />
          </View>
        </View>
      </ScreenContainer>
    );
  }

  // Step 1: Add People First, Then Snap Receipt
  if (!hasEnteredReview) {
    return (
      <ScreenContainer edges={[]} bottomPadding={48}>
        <View className="gap-5 pt-2">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            Snap-to-Split
          </Text>

          {/* 1. Add Participants First */}
          <Card variant="surface" className="gap-3">
            <Text className="font-display text-[16px] text-ink-primary">
              1. Who is splitting? ({participants.length})
            </Text>

            <View className="flex-row items-center gap-2">
              <TextInput
                value={personNameInput}
                onChangeText={setPersonNameInput}
                placeholder="Enter name"
                placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                onSubmitEditing={handleAddPersonByName}
                maxLength={80}
                className="min-h-[44px] flex-1 rounded-input border border-border-subtle bg-canvas px-3 text-[14px] text-ink-primary"
              />
              <Pressable
                onPress={handleAddPersonByName}
                accessibilityRole="button"
                accessibilityLabel="Add participant"
                className="min-h-[44px] min-w-[44px] items-center justify-center rounded-input bg-accent-lime px-3"
              >
                <Plus size={18} color={DARK_FOREST_COLORS.text.onLime} />
              </Pressable>
            </View>

            {availableFriends.length > 0 ? (
              <View className="gap-1.5">
                <Text className="text-[12px] text-ink-secondary">From your Circle</Text>
                <View className="flex-row flex-wrap gap-2">
                  {availableFriends.map((friend) => (
                    <Pressable
                      key={friend.user_id}
                      onPress={() =>
                        addParticipant({
                          userId: friend.user_id,
                          guestName: null,
                          displayName: friend.display_name,
                        })
                      }
                      className="min-h-[36px] flex-row items-center rounded-pill border border-border-subtle bg-canvas px-3"
                    >
                      <Text className="text-[12px] font-medium text-ink-primary">
                        + {friend.display_name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {participants.length > 0 ? (
              <View className="flex-row flex-wrap gap-2 pt-1">
                {participants.map((p) => (
                  <View
                    key={p.ref}
                    className="flex-row items-center gap-2 rounded-pill border border-border-subtle bg-canvas px-3.5 py-2"
                  >
                    <Text className="text-[13px] font-medium text-ink-primary">
                      {p.displayName}
                    </Text>
                    <Pressable
                      onPress={() => removeParticipant(p.ref)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${p.displayName}`}
                      hitSlop={8}
                    >
                      <X size={14} color={DARK_FOREST_COLORS.text.secondary} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>

          {/* 2. Snap Receipt */}
          <Card variant="surface" className="gap-4 p-5">
            {scanMutation.isPending ? (
              <View className="items-center gap-3 py-6">
                <ActivityIndicator size="large" color={DARK_FOREST_COLORS.accent.lime} />
                <Text className="text-[16px] font-semibold text-ink-primary">
                  Reading receipt...
                </Text>
              </View>
            ) : (
              <>
                <Text className="font-display text-[16px] text-ink-primary">
                  2. Scan your receipt
                </Text>

                <View className="gap-3">
                  <Button
                    label="Take Photo"
                    variant="lime"
                    fullWidth
                    icon={<Camera size={18} color={DARK_FOREST_COLORS.text.onLime} />}
                    onPress={() => handlePickReceipt('camera')}
                  />
                  <Button
                    label="Choose from Library"
                    variant="forest"
                    fullWidth
                    icon={<ImageIcon size={18} color={DARK_FOREST_COLORS.text.primary} />}
                    onPress={() => handlePickReceipt('library')}
                  />
                </View>
              </>
            )}
          </Card>

          {!user ? (
            <Card variant="secondary" className="gap-3">
              <StatusPill label="Guest Mode" tone="sky" />
              <Text className="text-[13px] leading-[18px] text-ink-secondary">
                Sign in to scan receipts and save links.
              </Text>
              <Button
                label="Sign In on Profile"
                variant="white"
                size="compact"
                onPress={() => router.push('/(tabs)/profile')}
              />
            </Card>
          ) : null}

          {scanError ? (
            <Card variant="secondary" className="gap-2 border-status-error">
              <StatusPill label="Could not scan receipt" tone="error" />
              <Text className="text-[13px] leading-[18px] text-ink-primary">{scanError}</Text>
            </Card>
          ) : null}

          <Pressable
            onPress={handleStartManual}
            accessibilityRole="button"
            className="min-h-[44px] items-center justify-center self-center px-4"
          >
            <Text className="text-[14px] font-medium text-accent-sky">
              Enter manually instead
            </Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  // Step 2: Receipt Items List (View/Add Only) + Scroll-Down Cue + Participants List (Tap to Assign Page)
  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <View className="gap-5">
        <View className="flex-row items-center justify-between gap-3">
          <Text
            className="flex-1 font-display-bold text-[24px] leading-[30px] tracking-[-0.48px] text-ink-primary"
            numberOfLines={1}
          >
            {title.trim() || 'Receipt Summary'}
          </Text>
          <Pressable
            onPress={handleResetToCapture}
            accessibilityRole="button"
            accessibilityLabel="Rescan receipt"
            className="min-h-[44px] flex-row items-center gap-1.5 rounded-pill border border-border-subtle bg-surface px-3.5"
          >
            <RotateCcw size={14} color={DARK_FOREST_COLORS.text.primary} />
            <Text className="text-[12px] font-semibold text-ink-primary">Rescan</Text>
          </Pressable>
        </View>

        {/* Top Section: Ordered Items List ONLY (No assignment controls here) */}
        <Card variant="surface" className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text className="font-display text-[16px] text-ink-primary">
              Ordered Items ({items.length})
            </Text>
            <Pressable
              onPress={() => setIsEditingCharges((prev) => !prev)}
              accessibilityRole="button"
              className="min-h-[36px] flex-row items-center gap-1 px-1.5"
            >
              <Pencil size={13} color={DARK_FOREST_COLORS.accent.sky} />
              <Text className="text-[12px] font-semibold text-accent-sky">
                {isEditingCharges ? 'Done' : 'Edit details'}
              </Text>
            </Pressable>
          </View>

          {items.length === 0 && !isAddingItem ? (
            <Text className="text-[13px] text-ink-secondary">No items yet.</Text>
          ) : null}

          {items.map((item) => {
            const lineTotal = BigInt(item.unitPrice || '0') * BigInt(item.quantity);
            const isEditing = editingItemRef === item.ref;
            const totalClaimed = getClaimedQuantity(item);
            const isFullyAssigned =
              item.quantity > 1
                ? totalClaimed >= item.quantity
                : Object.keys(item.assignments).length > 0;

            return (
              <View
                key={item.ref}
                className="border-b border-border-subtle pb-3 last:border-b-0 last:pb-0"
              >
                {isEditing ? (
                  <View className="gap-2 rounded-input border border-border-subtle bg-canvas p-3">
                    <TextInput
                      value={item.name}
                      onChangeText={(t) => updateItem(item.ref, { name: t })}
                      placeholder="Item name"
                      placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                      className="min-h-[44px] rounded-input border border-border-subtle bg-surface px-3 text-[14px] text-ink-primary"
                    />
                    <View className="flex-row items-center gap-2">
                      <TextInput
                        value={String(item.quantity)}
                        onChangeText={(t) =>
                          updateItem(item.ref, {
                            quantity: Math.max(1, Number.parseInt(parseInputDigits(t), 10) || 1),
                          })
                        }
                        keyboardType="number-pad"
                        placeholder="Qty"
                        placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                        className="min-h-[44px] w-[68px] rounded-input border border-border-subtle bg-surface px-3 text-[14px] text-ink-primary"
                      />
                      <TextInput
                        value={item.unitPrice}
                        onChangeText={(t) => updateItem(item.ref, { unitPrice: t })}
                        keyboardType="number-pad"
                        placeholder="Unit price (Rp)"
                        placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                        className="min-h-[44px] flex-1 rounded-input border border-border-subtle bg-surface px-3 text-[14px] text-ink-primary"
                      />
                      <Pressable
                        onPress={() => {
                          removeItem(item.ref);
                          setEditingItemRef(null);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${item.name}`}
                        className="min-h-[44px] min-w-[44px] items-center justify-center rounded-input border border-border-subtle bg-surface"
                      >
                        <Trash2 size={16} color={DARK_FOREST_COLORS.status.error} />
                      </Pressable>
                    </View>
                    <Pressable
                      onPress={() => setEditingItemRef(null)}
                      className="min-h-[36px] self-end justify-center px-2"
                    >
                      <Text className="text-[13px] font-semibold text-accent-lime">Done</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-1 gap-0.5">
                      <Text className="text-[15px] font-medium leading-[20px] text-ink-primary">
                        {item.quantity}× {item.name}
                      </Text>
                      <View className="flex-row flex-wrap items-center gap-1.5">
                        <CurrencyText amount={lineTotal} size="meta" tone="muted" />
                        {item.quantity > 1 ? (
                          <Text className="text-[12px] text-ink-secondary">
                            ({formatBigIntRupiah(BigInt(item.unitPrice || '0'))}/ea)
                          </Text>
                        ) : null}
                        {isFullyAssigned ? (
                          <Text className="text-[12px] text-ink-secondary">· Assigned</Text>
                        ) : item.quantity > 1 && totalClaimed > 0 ? (
                          <Text className="text-[12px] text-accent-sky">
                            · {item.quantity - totalClaimed} left
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    <Pressable
                      onPress={() => setEditingItemRef(item.ref)}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${item.name}`}
                      className="min-h-[40px] min-w-[40px] items-center justify-center"
                    >
                      <Pencil size={15} color={DARK_FOREST_COLORS.text.secondary} />
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })}

          {/* Compact Read-Only Charges Summary */}
          {!isEditingCharges && items.length > 0 ? (
            <View className="gap-1 border-t border-border-subtle pt-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-[13px] text-ink-secondary">Subtotal</Text>
                <CurrencyText amount={subtotalFromItems} size="row" tone="light" />
              </View>
              {hasTax ? (
                <View className="flex-row items-center justify-between">
                  <Text className="text-[13px] text-ink-secondary">Tax</Text>
                  <CurrencyText amount={taxAmount} size="row" tone="light" />
                </View>
              ) : null}
              {hasService ? (
                <View className="flex-row items-center justify-between">
                  <Text className="text-[13px] text-ink-secondary">Service</Text>
                  <CurrencyText amount={serviceAmount} size="row" tone="light" />
                </View>
              ) : null}
              {hasDiscount ? (
                <View className="flex-row items-center justify-between">
                  <Text className="text-[13px] text-ink-secondary">Discount</Text>
                  <CurrencyText amount={discountAmount} size="row" tone="light" negative />
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Expandable Charges & Title Editor */}
          {isEditingCharges ? (
            <View className="gap-3 border-t border-border-subtle pt-3">
              <View className="gap-1">
                <Text className="text-[12px] text-ink-secondary">Bill Title</Text>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Merchant or bill name"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  maxLength={100}
                  className="min-h-[44px] rounded-input border border-border-subtle bg-canvas px-3 text-[14px] text-ink-primary"
                />
              </View>
              <View className="flex-row gap-2">
                <View className="flex-1 gap-1">
                  <Text className="text-[12px] text-ink-secondary">Tax (Rp)</Text>
                  <TextInput
                    value={taxAmount}
                    onChangeText={(t) => setCharges({ taxAmount: t })}
                    keyboardType="number-pad"
                    className="min-h-[44px] rounded-input border border-border-subtle bg-canvas px-3 text-[14px] text-ink-primary"
                  />
                </View>
                <View className="flex-1 gap-1">
                  <Text className="text-[12px] text-ink-secondary">Service (Rp)</Text>
                  <TextInput
                    value={serviceAmount}
                    onChangeText={(t) => setCharges({ serviceAmount: t })}
                    keyboardType="number-pad"
                    className="min-h-[44px] rounded-input border border-border-subtle bg-canvas px-3 text-[14px] text-ink-primary"
                  />
                </View>
                <View className="flex-1 gap-1">
                  <Text className="text-[12px] text-ink-secondary">Discount (Rp)</Text>
                  <TextInput
                    value={discountAmount}
                    onChangeText={(t) => setCharges({ discountAmount: t })}
                    keyboardType="number-pad"
                    className="min-h-[44px] rounded-input border border-border-subtle bg-canvas px-3 text-[14px] text-ink-primary"
                  />
                </View>
              </View>
            </View>
          ) : null}

          {/* Expandable Add Missing Item Form */}
          {isAddingItem ? (
            <View className="gap-2 rounded-input border border-border-subtle bg-canvas p-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-[13px] font-medium text-ink-primary">Add missing item</Text>
                <Pressable
                  onPress={() => setIsAddingItem(false)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel adding item"
                >
                  <X size={16} color={DARK_FOREST_COLORS.text.secondary} />
                </Pressable>
              </View>
              <TextInput
                value={newItemName}
                onChangeText={setNewItemName}
                placeholder="Item name"
                placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                maxLength={120}
                className="min-h-[44px] rounded-input border border-border-subtle bg-surface px-3 text-[14px] text-ink-primary"
              />
              <View className="flex-row items-center gap-2">
                <TextInput
                  value={newItemQty}
                  onChangeText={(t) => setNewItemQty(parseInputDigits(t))}
                  keyboardType="number-pad"
                  placeholder="Qty"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  className="min-h-[44px] w-[68px] rounded-input border border-border-subtle bg-surface px-3 text-[14px] text-ink-primary"
                />
                <TextInput
                  value={newItemPrice}
                  onChangeText={(t) => setNewItemPrice(parseInputDigits(t))}
                  keyboardType="number-pad"
                  placeholder="Unit price (Rp)"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  onSubmitEditing={handleAddItem}
                  className="min-h-[44px] flex-1 rounded-input border border-border-subtle bg-surface px-3 text-[14px] text-ink-primary"
                />
                <Pressable
                  onPress={handleAddItem}
                  accessibilityRole="button"
                  accessibilityLabel="Save new item"
                  className="min-h-[44px] min-w-[44px] items-center justify-center rounded-input bg-accent-lime px-3"
                >
                  <Check size={18} color={DARK_FOREST_COLORS.text.onLime} />
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              onPress={() => setIsAddingItem(true)}
              accessibilityRole="button"
              className="min-h-[44px] flex-row items-center justify-center gap-1.5 rounded-input border border-border-subtle bg-canvas"
            >
              <Plus size={16} color={DARK_FOREST_COLORS.accent.lime} />
              <Text className="text-[13px] font-semibold text-accent-lime">Add missing item</Text>
            </Pressable>
          )}
        </Card>

        {/* Scroll-Down Indicator */}
        <View className="flex-row items-center justify-center gap-1.5 py-1">
          <ChevronDown size={16} color={DARK_FOREST_COLORS.accent.sky} />
          <Text className="text-[12px] font-semibold tracking-[0.2px] text-accent-sky">
            Scroll down to assign orders
          </Text>
          <ChevronDown size={16} color={DARK_FOREST_COLORS.accent.sky} />
        </View>

        {/* Participants List */}
        <Card variant="surface" className="gap-3">
          <View className="flex-row items-center justify-between gap-2">
            <Text className="flex-1 font-display text-[16px] text-ink-primary">
              Assign by Person ({participants.length})
            </Text>
            <View className="flex-row items-center gap-2">
              {participants.length > 0 && items.length > 0 ? (
                <Pressable
                  onPress={assignAllItemsEqually}
                  accessibilityRole="button"
                  className="min-h-[40px] justify-center rounded-pill border border-border-subtle bg-canvas px-3"
                >
                  <Text className="text-[12px] font-semibold text-accent-sky">Split all</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => setIsAddingParticipantInReview((prev) => !prev)}
                accessibilityRole="button"
                accessibilityLabel="Add person"
                className="h-11 w-11 items-center justify-center rounded-pill bg-accent-lime"
              >
                {isAddingParticipantInReview ? (
                  <X size={18} color={DARK_FOREST_COLORS.text.onLime} />
                ) : (
                  <Plus size={18} color={DARK_FOREST_COLORS.text.onLime} />
                )}
              </Pressable>
            </View>
          </View>

          {isAddingParticipantInReview ? (
            <View className="gap-2.5 rounded-input border border-border-subtle bg-canvas p-3">
              <View className="flex-row items-center gap-2">
                <TextInput
                  value={personNameInput}
                  onChangeText={setPersonNameInput}
                  placeholder="Enter name"
                  placeholderTextColor={DARK_FOREST_COLORS.text.secondary}
                  onSubmitEditing={() => {
                    handleAddPersonByName();
                    setIsAddingParticipantInReview(false);
                  }}
                  maxLength={80}
                  className="min-h-[44px] flex-1 rounded-input border border-border-subtle bg-surface px-3 text-[14px] text-ink-primary"
                />
                <Pressable
                  onPress={() => {
                    handleAddPersonByName();
                    setIsAddingParticipantInReview(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Confirm add person"
                  className="min-h-[44px] min-w-[44px] items-center justify-center rounded-input bg-accent-lime px-3"
                >
                  <Check size={18} color={DARK_FOREST_COLORS.text.onLime} />
                </Pressable>
              </View>

              {availableFriends.length > 0 ? (
                <View className="flex-row flex-wrap gap-2">
                  {availableFriends.map((friend) => (
                    <Pressable
                      key={friend.user_id}
                      onPress={() => {
                        addParticipant({
                          userId: friend.user_id,
                          guestName: null,
                          displayName: friend.display_name,
                        });
                      }}
                      className="min-h-[36px] flex-row items-center rounded-pill border border-border-subtle bg-surface px-3"
                    >
                      <Text className="text-[12px] font-medium text-ink-primary">
                        + {friend.display_name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {participants.length === 0 ? (
            <Text className="text-[13px] text-ink-secondary">Tap + to add people.</Text>
          ) : (
            <View className="gap-2">
              {participants.map((p) => {
                const stats = participantAssignedStats[p.ref];
                const itemCount = stats?.itemCount ?? 0;
                const totalShare = previewTotalByRef.get(p.ref);

                return (
                  <View
                    key={p.ref}
                    className="flex-row items-center gap-2 rounded-input border border-border-subtle bg-canvas px-3 py-2.5"
                  >
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/scan/assign/[ref]',
                          params: { ref: p.ref },
                        })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Assign orders for ${p.displayName}`}
                      className="min-h-[44px] flex-1 flex-row items-center gap-3"
                    >
                      <InitialAvatar
                        initials={getInitials(p.displayName)}
                        size={36}
                        selected={itemCount > 0}
                      />
                      <View className="flex-1">
                        <Text
                          className="text-[15px] font-medium leading-[20px] text-ink-primary"
                          numberOfLines={1}
                        >
                          {p.displayName}
                        </Text>
                        <Text className="text-[12px] text-ink-secondary" numberOfLines={1}>
                          {itemCount > 0
                            ? `${itemCount} item${itemCount === 1 ? '' : 's'}${
                                totalShare !== undefined ? ` · ${formatBigIntRupiah(totalShare)}` : ''
                              }`
                            : 'Tap to add orders'}
                        </Text>
                      </View>
                      <ChevronRight size={18} color={DARK_FOREST_COLORS.text.secondary} />
                    </Pressable>

                    <Pressable
                      onPress={() => removeParticipant(p.ref)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${p.displayName}`}
                      className="min-h-[40px] min-w-[36px] items-center justify-center"
                    >
                      <X size={15} color={DARK_FOREST_COLORS.text.secondary} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        {/* Tax Mode & Live Breakdown */}
        <Card variant="focalLime" className="gap-3">
          <View
            className="flex-row rounded-input bg-ink-on-lime/10 p-1"
            accessibilityRole="tablist"
            accessibilityLabel="Tax split mode"
          >
            {MODES.map((mode) => {
              const isSelected = splitMode === mode.id;
              return (
                <Pressable
                  key={mode.id}
                  onPress={() => setSplitMode(mode.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isSelected }}
                  className={`min-h-[40px] flex-1 items-center justify-center rounded-[8px] px-2 ${
                    isSelected ? 'bg-ink-on-lime' : ''
                  }`}
                >
                  <Text
                    className={`text-[12px] font-semibold ${
                      isSelected ? 'text-accent-lime' : 'text-ink-on-lime'
                    }`}
                  >
                    {mode.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {activeMode ? (
            <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime opacity-80">
              {activeMode.description}
            </Text>
          ) : null}

          {previewState.result ? (
            <>
              <View className="flex-row items-baseline justify-between">
                <CurrencyText amount={previewState.result.grandTotal} size="hero" tone="onLime" />
                <Text className="text-[12px] font-medium text-ink-on-lime opacity-80">
                  {activeMode?.label}
                </Text>
              </View>
              <View className="gap-1.5">
                {previewState.result.participants.map((row) => {
                  const p = participants.find((item) => item.ref === row.ref);
                  return (
                    <View
                      key={row.ref}
                      className="flex-row items-center justify-between border-t border-ink-on-lime/15 pt-1.5"
                    >
                      <Text className="text-[14px] font-medium text-ink-on-lime">
                        {p?.displayName ?? row.ref}
                      </Text>
                      <CurrencyText amount={row.calculatedTotal} size="row" tone="onLime" />
                    </View>
                  );
                })}
              </View>
              {partialQuantityWarnings.length > 0 ? (
                <Text className="text-[12px] font-semibold text-ink-on-lime opacity-80">
                  Still unassigned: {partialQuantityWarnings.join(', ')}
                </Text>
              ) : null}
            </>
          ) : (
            <Text className="text-[14px] font-medium leading-[20px] text-ink-on-lime">
              {unassignedCount > 0
                ? `${unassignedCount} item${unassignedCount === 1 ? '' : 's'} unassigned`
                : (previewState.error ?? 'Assign items to see totals')}
            </Text>
          )}
        </Card>

        {user ? (
          <Card variant="surface" className="flex-row items-center justify-between gap-3">
            <View className="flex-1">
              <Text className="text-[14px] font-medium text-ink-primary">
                Include public payout info
              </Text>
              <Text className="text-[12px] text-ink-secondary">
                Show public bank or QRIS on bill link
              </Text>
            </View>
            <Switch
              value={publicPayoutInfoEnabled}
              onValueChange={setPublicPayoutInfoEnabled}
              trackColor={{
                false: DARK_FOREST_COLORS.bg.surfaceSecondary,
                true: DARK_FOREST_COLORS.accent.lime,
              }}
              thumbColor={DARK_FOREST_COLORS.text.primary}
            />
          </Card>
        ) : null}

        {saveError ? (
          <Card variant="secondary" className="border-status-error">
            <Text className="text-[13px] text-status-error">{saveError}</Text>
          </Card>
        ) : null}

        {user ? (
          <Button
            label={saveMutation.isPending ? 'Saving bill...' : 'Generate Shareable Bill'}
            variant="lime"
            fullWidth
            disabled={
              saveMutation.isPending ||
              !previewState.result ||
              participants.length < 2 ||
              partialQuantityWarnings.length > 0
            }
            onPress={() => saveMutation.mutate()}
          />
        ) : (
          <Button
            label="Sign In to Save & Share"
            variant="lime"
            fullWidth
            onPress={() => router.push('/(tabs)/profile')}
          />
        )}
      </View>
    </ScreenContainer>
  );
}
