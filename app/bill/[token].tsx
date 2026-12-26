import React, { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Platform, Pressable, Share, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, ChevronDown, Copy, Download, QrCode, RefreshCw, Share2 } from 'lucide-react-native';
import { Button } from '@/components/ui/Button';
import { CurrencyText } from '@/components/ui/CurrencyText';
import { InitialAvatar } from '@/components/ui/InitialAvatar';
import { AnimatedAccordion, FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard, ErrorStateCard, LoadingSkeleton } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';
import {
  fetchPublicBillByToken,
  fetchPublicBillQrisUrl,
  getPublicBillCardUrl,
  PublicBillError,
  type PublicBillQrisMedia,
  type PublicPayoutMethod,
} from '@/lib/api/publicBill';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { triggerSelectionHaptic } from '@/utils/haptics';

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return '??';
  }
  const first = parts[0] ?? '';
  const second = parts[1] ?? '';
  if (second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  }
  return first.slice(0, 2).toUpperCase();
}

function formatBillDate(isoDate: string): string {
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

function parsePositiveBigInt(value: string): bigint {
  return /^\d+$/.test(value) ? BigInt(value) : 0n;
}

function getWebOrigin(): string | undefined {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return undefined;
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
      // Fall through to Share fallback
    }
  }

  try {
    await Share.share({ message: text, title });
    return 'shared';
  } catch {
    return 'failed';
  }
}

export default function PublicBillScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const rawToken = Array.isArray(params.token) ? params.token[0] : params.token;
  const token = rawToken?.trim() ?? '';

  const [itemsExpanded, setItemsExpanded] = useState(false);
  const reducedMotion = useReducedMotion();
  const chevronProgress = useSharedValue(0);
  const chevronAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronProgress.value * 180}deg` }],
  }));

  const [copiedMethodKey, setCopiedMethodKey] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [qrisMedia, setQrisMedia] = useState<PublicBillQrisMedia | null>(null);
  const [qrisExpiresAt, setQrisExpiresAt] = useState<number | null>(null);
  const [qrisNow, setQrisNow] = useState<number>(() => Date.now());
  const [qrisLoading, setQrisLoading] = useState(false);
  const [qrisError, setQrisError] = useState<string | null>(null);

  const billQuery = useQuery({
    queryKey: ['public-bill', token],
    queryFn: () => fetchPublicBillByToken(token),
    enabled: Boolean(token),
    retry: (failureCount, error) => {
      if (error instanceof PublicBillError && error.code === 'BILL_NOT_FOUND') {
        return false;
      }
      return failureCount < 1;
    },
  });

  useEffect(() => {
    if (!qrisExpiresAt) {
      return;
    }
    const interval = setInterval(() => {
      setQrisNow(Date.now());
    }, 15_000);
    return () => clearInterval(interval);
  }, [qrisExpiresAt]);

  const qrisRemainingMinutes = useMemo(() => {
    if (!qrisExpiresAt) {
      return 0;
    }
    const remainingMs = qrisExpiresAt - qrisNow;
    if (remainingMs <= 0) {
      return 0;
    }
    return Math.ceil(remainingMs / 60_000);
  }, [qrisExpiresAt, qrisNow]);

  const isQrisExpired = Boolean(qrisMedia && qrisExpiresAt && qrisNow >= qrisExpiresAt);

  const handleToggleItems = () => {
    triggerSelectionHaptic();
    const nextExpanded = !itemsExpanded;
    setItemsExpanded(nextExpanded);
    if (reducedMotion) {
      chevronProgress.set(nextExpanded ? 1 : 0);
      return;
    }
    chevronProgress.set(
      withTiming(nextExpanded ? 1 : 0, {
        duration: 240,
        easing: Easing.bezier(0.25, 1, 0.5, 1),
      }),
    );
  };

  const handleLoadQris = async () => {
    if (!token || qrisLoading) {
      return;
    }
    triggerSelectionHaptic();
    setQrisLoading(true);
    setQrisError(null);
    try {
      const media = await fetchPublicBillQrisUrl(token);
      setQrisMedia(media);
      const now = Date.now();
      setQrisNow(now);
      setQrisExpiresAt(now + media.expiresIn * 1000);
    } catch (err) {
      const message =
        err instanceof PublicBillError
          ? err.message
          : 'Could not load QRIS right now. Please try again.';
      setQrisError(message);
    } finally {
      setQrisLoading(false);
    }
  };

  const handleCopyMethod = async (method: PublicPayoutMethod, key: string) => {
    const accountText = method.account_number?.trim();
    if (!accountText) {
      return;
    }
    triggerSelectionHaptic();
    const outcome = await copyOrShareText(accountText, `${method.provider} Account Number`);
    if (outcome === 'copied') {
      setCopiedMethodKey(key);
      setTimeout(() => {
        setCopiedMethodKey((prev) => (prev === key ? null : prev));
      }, 2_000);
    }
  };

  const handleOpenPngCard = async () => {
    if (!token) {
      return;
    }
    const cardUrl = getPublicBillCardUrl(token, getWebOrigin());
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(cardUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      await Linking.openURL(cardUrl);
    } catch {
      // Ignore if device has no handler for relative URL
    }
  };

  const handleShareLink = async (billTitle: string) => {
    if (!token) {
      return;
    }
    triggerSelectionHaptic();
    const webOrigin = getWebOrigin();
    const resolvedOrigin = (webOrigin ?? process.env.EXPO_PUBLIC_APP_URL ?? '')
      .trim()
      .replace(/\/+$/, '');
    const shareUrl = resolvedOrigin
      ? `${resolvedOrigin}/bill/${encodeURIComponent(token)}`
      : `/bill/${encodeURIComponent(token)}`;

    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({
          title: `${billTitle} • saveyourupiah`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fall through to clipboard
      }
    }

    const outcome = await copyOrShareText(shareUrl, `${billTitle} • saveyourupiah`);
    if (outcome === 'copied') {
      setShareFeedback('Link Copied');
      setTimeout(() => setShareFeedback(null), 2_000);
    }
  };

  const isUnavailable =
    !token ||
    (billQuery.error instanceof PublicBillError && billQuery.error.code === 'BILL_NOT_FOUND');

  if (isUnavailable) {
    return (
      <ScreenContainer bottomPadding={48}>
        <View className="gap-6 pt-4">
          <View className="gap-2.5">
            <StatusPill label="Read-Only • No Login Needed" tone="sky" />
            <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
              Bill Unavailable
            </Text>
          </View>

          <EmptyStateCard
            title="Bill Unavailable"
            description="This bill link is unavailable or has been revoked by the host. Ask the host for an updated link."
            primaryActionLabel="Open saveyourupiah Home"
            primaryVariant="lime"
            onPrimaryAction={() => router.replace('/(tabs)')}
          />
        </View>
      </ScreenContainer>
    );
  }

  if (billQuery.isPending) {
    return (
      <ScreenContainer bottomPadding={48}>
        <View className="gap-6 pt-4">
          <View className="gap-2.5">
            <StatusPill label="Read-Only • No Login Needed" tone="sky" />
            <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
              Loading Shared Bill
            </Text>
          </View>
          <LoadingSkeleton rows={4} />
        </View>
      </ScreenContainer>
    );
  }

  if (billQuery.isError || !billQuery.data) {
    const errorMessage =
      billQuery.error instanceof PublicBillError
        ? billQuery.error.message
        : 'Could not load this bill. Check your connection and try again.';

    return (
      <ScreenContainer bottomPadding={48}>
        <View className="gap-6 pt-4">
          <StatusPill label="Read-Only • No Login Needed" tone="sky" />
          <ErrorStateCard message={errorMessage} onRetry={() => void billQuery.refetch()} />
        </View>
      </ScreenContainer>
    );
  }

  const { bill, participants, items, payout } = billQuery.data;
  const splitModeLabel = bill.split_mode === 'proportional' ? 'Proportional' : 'Equal';
  const paidCount = participants.filter((p) => p.is_paid).length;
  const taxAmount = parsePositiveBigInt(bill.tax_amount);
  const serviceAmount = parsePositiveBigInt(bill.service_amount);
  const discountAmount = parsePositiveBigInt(bill.discount_amount);
  const transferMethods = payout.enabled
    ? payout.methods.filter((method) => method.type !== 'qris' && Boolean(method.account_number))
    : [];

  return (
    <ScreenContainer bottomPadding={48}>
      <View className="gap-6 pt-2">
        <View className="flex-row items-center justify-between gap-2">
          <StatusPill label="Read-Only • No Login Needed" tone="sky" />
          <StatusPill label={`${paidCount}/${participants.length} Paid`} tone="darkSky" />
        </View>

        <View className="overflow-hidden rounded-hero border border-border-subtle bg-surface">
          {/* Focal Lemon Lime Hero Block (Rule 1: dark forest ink only) */}
          <FadeInEntrance delay={0}>
            <View className="gap-3.5 bg-accent-lime p-5">
              <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1 gap-1">
                  <Text className="font-display-bold text-[24px] leading-[30px] tracking-[-0.48px] text-ink-on-lime">
                    {bill.title}
                  </Text>
                  <Text className="text-[13px] font-medium leading-[18px] text-ink-on-lime-muted">
                    Split Bill • {formatBillDate(bill.created_at)}
                  </Text>
                </View>
                <View className="rounded-pill bg-surface px-2.5 py-1">
                  <Text className="text-[11px] font-semibold leading-[14px] tracking-[0.33px] text-ink-primary">
                    {splitModeLabel}
                  </Text>
                </View>
              </View>

              <CurrencyText amount={bill.grand_total} size="hero" tone="onLime" animated />

              <View className="gap-1.5 border-t border-ink-on-lime/15 pt-3">
                <View className="flex-row items-center justify-between">
                  <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
                    Subtotal
                  </Text>
                  <CurrencyText amount={bill.subtotal} size="meta" tone="onLime" />
                </View>
                {taxAmount > 0n ? (
                  <View className="flex-row items-center justify-between">
                    <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
                      Tax
                    </Text>
                    <CurrencyText amount={bill.tax_amount} size="meta" tone="onLime" />
                  </View>
                ) : null}
                {serviceAmount > 0n ? (
                  <View className="flex-row items-center justify-between">
                    <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
                      Service
                    </Text>
                    <CurrencyText amount={bill.service_amount} size="meta" tone="onLime" />
                  </View>
                ) : null}
                {discountAmount > 0n ? (
                  <View className="flex-row items-center justify-between">
                    <Text className="text-[12px] font-medium leading-[16px] text-ink-on-lime-muted">
                      Discount
                    </Text>
                    <CurrencyText amount={bill.discount_amount} size="meta" tone="onLime" negative />
                  </View>
                ) : null}
              </View>
            </View>
          </FadeInEntrance>

          {/* Per-Person Breakdown */}
          <FadeInEntrance delay={60}>
            <View className="px-5 py-3">
              <Text className="pb-2 pt-1 text-[11px] font-semibold uppercase tracking-[0.44px] text-ink-secondary">
                Per-Person Breakdown
              </Text>

              {participants.map((participant, index) => (
                <View
                  key={`${participant.display_name}-${index}`}
                  className={`flex-row items-center justify-between gap-3 py-3.5 ${
                    index > 0 ? 'border-t border-border-subtle' : ''
                  }`}
                >
                  <View className="flex-1 flex-row items-center gap-3">
                    <InitialAvatar
                      initials={getInitials(participant.display_name)}
                      size={36}
                      accessibilityLabel={participant.display_name}
                    />
                    <View className="flex-1 gap-1">
                      <Text
                        className="text-[15px] font-medium leading-[20px] text-ink-primary"
                        numberOfLines={1}
                      >
                        {participant.display_name}
                      </Text>
                      <View className="flex-row items-center gap-2">
                        <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                          {participant.item_count}{' '}
                          {participant.item_count === 1 ? 'item' : 'items'}
                        </Text>
                        <StatusPill
                          label={participant.is_paid ? 'Paid' : 'Unpaid'}
                          tone={participant.is_paid ? 'sky' : 'darkSky'}
                        />
                      </View>
                    </View>
                  </View>

                  <CurrencyText amount={participant.calculated_total} size="row" tone="light" />
                </View>
              ))}
            </View>
          </FadeInEntrance>

          {/* Collapsible Receipt Items */}
          <View className="border-t border-border-subtle px-5 py-3">
            <Pressable
              onPress={handleToggleItems}
              accessibilityRole="button"
              accessibilityState={{ expanded: itemsExpanded }}
              accessibilityLabel={`Toggle receipt items (${items.length})`}
              className="min-h-[44px] flex-row items-center justify-between"
            >
              <Text className="font-display text-[15px] leading-[20px] text-ink-primary">
                Receipt Items ({items.length})
              </Text>
              <Animated.View style={chevronAnimatedStyle}>
                <ChevronDown
                  size={18}
                  color={DARK_FOREST_COLORS.text.secondary}
                  strokeWidth={ICON_STROKE_WIDTH}
                />
              </Animated.View>
            </Pressable>

            <AnimatedAccordion expanded={itemsExpanded}>
              <View className="mt-2 gap-2.5 border-t border-border-subtle pt-3">
                {items.map((item, idx) => {
                  const lineTotal = BigInt(item.quantity) * parsePositiveBigInt(item.unit_price);
                  return (
                    <View
                      key={`${item.name}-${idx}`}
                      className="flex-row items-start justify-between gap-3"
                    >
                      <View className="flex-1 gap-0.5">
                        <Text className="text-[14px] font-medium leading-[20px] text-ink-primary">
                          {item.name}
                        </Text>
                        <View className="flex-row items-center gap-1">
                          <Text className="text-[12px] font-normal leading-[16px] text-ink-secondary">
                            {item.quantity} x
                          </Text>
                          <CurrencyText amount={item.unit_price} size="meta" tone="muted" />
                        </View>
                      </View>
                      <CurrencyText amount={lineTotal} size="row" tone="light" />
                    </View>
                  );
                })}
              </View>
            </AnimatedAccordion>
          </View>

          {/* Payout Section: strictly hidden unless payout.enabled === true */}
          {payout.enabled && (transferMethods.length > 0 || payout.qris_available) ? (
            <FadeInEntrance delay={120}>
              <View className="mx-4 mb-4 gap-4 rounded-card border border-border-subtle bg-surface-secondary p-4">
                <Text className="text-[12px] font-semibold uppercase tracking-[0.44px] text-ink-secondary">
                  Transfer to Host
                </Text>

                {transferMethods.map((method, idx) => {
                  const methodKey = `${method.provider}-${method.account_number ?? idx}`;
                  const isCopied = copiedMethodKey === methodKey;
                  return (
                    <View
                      key={methodKey}
                      className={`flex-row items-center justify-between gap-3 ${
                        idx > 0 ? 'border-t border-border-subtle pt-3' : ''
                      }`}
                    >
                      <View className="flex-1 gap-0.5">
                        <Text className="text-[15px] font-semibold leading-[20px] text-ink-primary">
                          {method.provider} {method.account_number}
                        </Text>
                        {method.account_name ? (
                          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                            a/n {method.account_name}
                          </Text>
                        ) : null}
                      </View>
                      <Button
                        label={isCopied ? 'Copied' : 'Copy'}
                        variant="sky"
                        size="compact"
                        haptic={false}
                        icon={
                          isCopied ? (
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
                        onPress={() => void handleCopyMethod(method, methodKey)}
                        accessibilityLabel={`Copy ${method.provider} account number`}
                      />
                    </View>
                  );
                })}

                {payout.qris_available ? (
                  <View
                    className={`gap-3 ${
                      transferMethods.length > 0 ? 'border-t border-border-subtle pt-3.5' : ''
                    }`}
                  >
                    {qrisMedia ? (
                      <View className="items-center gap-3">
                        <View className="rounded-input bg-white p-3">
                          <Image
                            source={{ uri: qrisMedia.signedUrl }}
                            accessibilityLabel="Host QRIS payment code"
                            style={{ width: 200, height: 200 }}
                            resizeMode="contain"
                          />
                        </View>
                        <Text className="text-center text-[12px] font-normal leading-[16px] text-ink-secondary">
                          {isQrisExpired
                            ? 'This temporary QRIS link has expired. Tap refresh to load a new one.'
                            : `Temporary QRIS image • Valid for ~${Math.max(1, qrisRemainingMinutes)} min`}
                        </Text>
                        <Button
                          label={qrisLoading ? 'Refreshing...' : 'Refresh QRIS'}
                          variant="forest"
                          size="compact"
                          haptic={false}
                          disabled={qrisLoading}
                          icon={
                            <RefreshCw
                              size={15}
                              color={DARK_FOREST_COLORS.text.primary}
                              strokeWidth={ICON_STROKE_WIDTH}
                            />
                          }
                          onPress={() => void handleLoadQris()}
                        />
                      </View>
                    ) : (
                      <Button
                        label={qrisLoading ? 'Loading QRIS...' : 'Show QRIS'}
                        variant="forest"
                        size="compact"
                        haptic={false}
                        disabled={qrisLoading}
                        icon={
                          <QrCode
                            size={16}
                            color={DARK_FOREST_COLORS.text.primary}
                            strokeWidth={ICON_STROKE_WIDTH}
                          />
                        }
                        onPress={() => void handleLoadQris()}
                      />
                    )}

                    {qrisError ? (
                      <Text className="text-[12px] font-normal leading-[16px] text-status-error">
                        {qrisError}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </FadeInEntrance>
          ) : null}
        </View>

        {/* Primary Actions: Share Link (Lime slot #2) + Save / Open PNG Card (White) */}
        <View className="gap-3">
          <Button
            label={shareFeedback ?? 'Share Link'}
            variant="lime"
            fullWidth
            haptic={false}
            icon={
              <Share2
                size={18}
                color={DARK_FOREST_COLORS.text.onLime}
                strokeWidth={ICON_STROKE_WIDTH}
              />
            }
            onPress={() => void handleShareLink(bill.title)}
          />
          <Button
            label="Save / Open PNG Card"
            variant="white"
            fullWidth
            icon={
              <Download
                size={18}
                color={DARK_FOREST_COLORS.text.onWhite}
                strokeWidth={ICON_STROKE_WIDTH}
              />
            }
            onPress={() => void handleOpenPngCard()}
          />
        </View>

        {/* Privacy & Non-Custodial Disclosure Footer (PRD §10.4, §11.3, §13.8) */}
        <View className="gap-1.5 rounded-card border border-border-subtle bg-surface-secondary p-4">
          <Text className="text-[12px] font-semibold leading-[16px] text-ink-primary">
            Non-Custodial & Privacy Notice
          </Text>
          <Text className="text-[12px] font-normal leading-[18px] text-ink-secondary">
            saveyourupiah tracks split bills only and never holds, transfers, or guarantees funds.
            Paid labels reflect the host&apos;s record, not bank verification. If the host revokes
            this link, previously downloaded PNG cards or screenshots cannot be recalled.
          </Text>
        </View>
      </View>
    </ScreenContainer>
  );
}
