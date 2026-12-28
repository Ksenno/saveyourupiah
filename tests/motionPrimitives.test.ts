import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DARK_FOREST_COLORS } from '@/theme/tokens';

const mockPlatform = { OS: 'ios' as 'ios' | 'android' | 'web' };

const mockHaptics = {
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
    Heavy: 'heavy',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
  selectionAsync: vi.fn<() => Promise<void>>(),
  impactAsync: vi.fn<(style?: string) => Promise<void>>(),
  notificationAsync: vi.fn<(type?: string) => Promise<void>>(),
};

vi.mock('react-native', () => ({
  Platform: mockPlatform,
  Pressable: 'Pressable',
  StyleSheet: {
    flatten: (style: unknown) => style,
  },
  Text: 'Text',
  View: 'View',
}));

vi.mock('expo-haptics', () => mockHaptics);

vi.mock('react-native-reanimated', () => ({
  default: {
    View: 'Animated.View',
  },
  Easing: {
    bezier: () => (t: number) => t,
    cubic: (t: number) => t,
    out: (fn: (t: number) => number) => fn,
  },
  Extrapolation: { CLAMP: 'clamp' },
  interpolate: (v: number) => v,
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  useSharedValue: (initial: number) => ({ value: initial, set: () => {} }),
  withDelay: (_ms: number, v: unknown) => v,
  withSequence: (...vals: unknown[]) => vals[vals.length - 1],
  withSpring: (v: number) => v,
  withTiming: (v: number) => v,
}));

const hapticsModule = await import('@/utils/haptics');
const currencyModule = await import('@/components/ui/CurrencyText');
const segmentedModule = await import('@/components/ui/SlidingSegmentedControl');
const motionModule = await import('@/components/ui/MotionPrimitives');

describe('haptics wrapper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPlatform.OS = 'ios';
    mockHaptics.selectionAsync.mockResolvedValue(undefined);
    mockHaptics.impactAsync.mockResolvedValue(undefined);
    mockHaptics.notificationAsync.mockResolvedValue(undefined);
  });

  it('is a no-op on web', () => {
    mockPlatform.OS = 'web';

    hapticsModule.triggerSelectionHaptic();
    hapticsModule.triggerImpactHaptic('medium');
    hapticsModule.triggerNotificationHaptic('success');

    expect(mockHaptics.selectionAsync).not.toHaveBeenCalled();
    expect(mockHaptics.impactAsync).not.toHaveBeenCalled();
    expect(mockHaptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('dispatches selection, impact, and notification haptics on native', () => {
    hapticsModule.triggerSelectionHaptic();
    hapticsModule.triggerImpactHaptic();
    hapticsModule.triggerImpactHaptic('heavy');
    hapticsModule.triggerNotificationHaptic('success');
    hapticsModule.triggerNotificationHaptic('error');

    expect(mockHaptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(mockHaptics.impactAsync).toHaveBeenNthCalledWith(1, 'light');
    expect(mockHaptics.impactAsync).toHaveBeenNthCalledWith(2, 'heavy');
    expect(mockHaptics.notificationAsync).toHaveBeenNthCalledWith(1, 'success');
    expect(mockHaptics.notificationAsync).toHaveBeenNthCalledWith(2, 'error');
  });

  it('never throws when expo-haptics rejects or throws synchronously', () => {
    mockHaptics.selectionAsync.mockRejectedValueOnce(new Error('unsupported'));
    mockHaptics.impactAsync.mockImplementationOnce(() => {
      throw new Error('simulator');
    });

    expect(() => hapticsModule.triggerSelectionHaptic()).not.toThrow();
    expect(() => hapticsModule.triggerImpactHaptic('light')).not.toThrow();
  });
});

describe('CurrencyText odometer helpers', () => {
  it('formats integer Rupiah amounts across bigint, number, and string inputs', () => {
    expect(currencyModule.formatCurrencyIntegerDigits(284500)).toEqual({
      digits: '284.500',
      isNeg: false,
    });
    expect(currencyModule.formatCurrencyIntegerDigits(-15000n)).toEqual({
      digits: '15.000',
      isNeg: true,
    });
    expect(currencyModule.formatCurrencyIntegerDigits('4200000')).toEqual({
      digits: '4.200.000',
      isNeg: false,
    });
    expect(currencyModule.formatCurrencyIntegerDigits('not-a-number')).toEqual({
      digits: '0',
      isNeg: false,
    });
    expect(currencyModule.formatCurrencyIntegerDigits(Number.NaN)).toEqual({
      digits: '0',
      isNeg: false,
    });
  });

  it('keys digit and separator slots from the right so place values stay stable', () => {
    const before = currencyModule.buildOdometerSlots('95.000');
    const after = currencyModule.buildOdometerSlots('105.000');

    expect(before.map((s) => s.key)).toEqual([
      'digit-5',
      'digit-4',
      'sep-3',
      'digit-2',
      'digit-1',
      'digit-0',
    ]);
    expect(after.slice(1).map((s) => s.key)).toEqual(before.map((s) => s.key));
    expect(after[0]).toEqual({ key: 'digit-6', char: '1', digit: 1 });
    expect(before[2]).toEqual({ key: 'sep-3', char: '.', digit: null });
  });
});

describe('SlidingSegmentedControl helpers', () => {
  it('resolves the active segment index and falls back to 0 when unmatched', () => {
    const options = [
      { value: 'proportional', label: 'Proportional' },
      { value: 'equal', label: 'Equal' },
    ] as const;

    expect(segmentedModule.resolveSegmentedIndex(options, 'proportional')).toBe(0);
    expect(segmentedModule.resolveSegmentedIndex(options, 'equal')).toBe(1);
    expect(segmentedModule.resolveSegmentedIndex(options, 'other' as 'equal')).toBe(0);
  });

  it('prevents segmented pill spring overshoot outside the track bounds', () => {
    const { damping, stiffness, mass, overshootClamping } = segmentedModule.SLIDE_SPRING;
    const criticalDamping = 2 * Math.sqrt(stiffness * mass);

    expect(overshootClamping).toBe(true);
    expect(damping).toBeGreaterThanOrEqual(criticalDamping);
    expect(segmentedModule.clampPillTranslateX(-12, 160)).toBe(0);
    expect(segmentedModule.clampPillTranslateX(80, 160)).toBe(80);
    expect(segmentedModule.clampPillTranslateX(174, 160)).toBe(160);
    expect(segmentedModule.clampPillTranslateX(Number.NaN, 160)).toBe(0);
    expect(segmentedModule.clampPillTranslateX(50, 0)).toBe(0);
  });
});

describe('MotionPrimitives helpers and design invariants', () => {
  it('clamps progress percent strictly between 0 and 100', () => {
    expect(motionModule.clampProgressPercent(-20)).toBe(0);
    expect(motionModule.clampProgressPercent(0)).toBe(0);
    expect(motionModule.clampProgressPercent(64.5)).toBe(64.5);
    expect(motionModule.clampProgressPercent(145)).toBe(100);
    expect(motionModule.clampProgressPercent(Number.NaN)).toBe(0);
    expect(motionModule.clampProgressPercent(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('caps FadeInEntrance delay at MAX_ENTRANCE_DELAY_MS (180ms)', () => {
    expect(motionModule.MAX_ENTRANCE_DELAY_MS).toBe(180);
    expect(motionModule.clampEntranceDelay(-50)).toBe(0);
    expect(motionModule.clampEntranceDelay(80)).toBe(80);
    expect(motionModule.clampEntranceDelay(450)).toBe(180);
    expect(motionModule.clampEntranceDelay(Number.NaN)).toBe(0);
  });

  it('defines 8 flat geometric celebration particles strictly in lime and sky tokens', () => {
    expect(motionModule.CELEBRATION_PARTICLES).toHaveLength(8);
    const allowedColors = new Set<string>([
      DARK_FOREST_COLORS.accent.lime,
      DARK_FOREST_COLORS.accent.sky,
    ]);
    for (const particle of motionModule.CELEBRATION_PARTICLES) {
      expect(allowedColors.has(particle.color)).toBe(true);
      expect(Math.hypot(particle.dx, particle.dy)).toBeGreaterThan(30);
    }
  });
});
