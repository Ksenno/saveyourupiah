import React, { useEffect } from 'react';
import { BackHandler, Platform, Pressable, Text, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { QrCode, Receipt, ScanLine, Upload } from 'lucide-react-native';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { triggerImpactHaptic, triggerSelectionHaptic } from '@/utils/haptics';

export type ScanDestination = '/scan/receipt' | '/scan/friend-qr' | '/scan/transfer-proof';

interface ScanHubModalProps {
  visible: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (route: ScanDestination) => void;
  bottomOffset: number;
}

interface RadialScanOption {
  route: ScanDestination;
  label: string;
  accessibilityDescription: string;
  dx: number;
  dy: number;
  circleSize: number;
  isPrimary?: boolean;
  icon: React.ReactNode;
}

const ANCHOR_SIZE = 52;
const ITEM_HIT_WIDTH = 88;

// Stagger rhythm matched 1:1 to each liquid pulse (45ms bulge + 55ms return = 100ms)
// so every beat is clearly readable at 60fps with zero jitter.
const OPEN_STAGGER_MS = 100;
const CLOSE_STAGGER_MS = 100;
const CLOSE_DURATION_MS = 260;
const CLOSE_IMPACT_DELAY_MS = 210;

const TWITCH_KICK_MS = 45;
const TWITCH_RELAX_MS = OPEN_STAGGER_MS - TWITCH_KICK_MS; // 55ms
const TWITCH_KICK_EASING = Easing.out(Easing.cubic);
const TWITCH_RELAX_EASING = Easing.inOut(Easing.sin);

const TWITCH_SETTLE_SPRING = {
  damping: 15,
  stiffness: 220,
  mass: 0.75,
} as const;

// Smooth critically damped glide on open (no chaotic bounce between neighboring icons)
const SPRING_OPEN_CONFIG = {
  damping: 20,
  stiffness: 185,
  mass: 0.9,
} as const;

// Graceful pull-away accelerating gently into the center hub so absorption pulses land on impact
const CLOSE_EASING = Easing.bezier(0.38, 0, 0.72, 0.45);

const RADIAL_OPTIONS: RadialScanOption[] = [
  {
    route: '/scan/friend-qr',
    label: 'Friend QR',
    accessibilityDescription: 'Add a friend to your circle',
    dx: -96,
    dy: -68,
    circleSize: 52,
    icon: (
      <QrCode
        size={20}
        color={DARK_FOREST_COLORS.text.primary}
        strokeWidth={ICON_STROKE_WIDTH}
      />
    ),
  },
  {
    route: '/scan/receipt',
    label: 'Receipt',
    accessibilityDescription: 'Split a hangout bill from a receipt photo',
    dx: 0,
    dy: -112,
    circleSize: 56,
    isPrimary: true,
    icon: (
      <Receipt
        size={22}
        color={DARK_FOREST_COLORS.text.onLime}
        strokeWidth={ICON_STROKE_WIDTH}
      />
    ),
  },
  {
    route: '/scan/transfer-proof',
    label: 'Proof',
    accessibilityDescription: 'Log a contribution for a Treasurer goal',
    dx: 96,
    dy: -68,
    circleSize: 52,
    icon: (
      <Upload
        size={20}
        color={DARK_FOREST_COLORS.text.primary}
        strokeWidth={ICON_STROKE_WIDTH}
      />
    ),
  },
];

interface RadialFanItemProps {
  option: RadialScanOption;
  progress: SharedValue<number>;
  visible: boolean;
  reducedMotion: boolean;
  onSelect: (route: ScanDestination) => void;
}

function RadialFanItem({
  option,
  progress,
  visible,
  reducedMotion,
  onSelect,
}: RadialFanItemProps) {
  const pressScale = useSharedValue(1);

  const animatedContainerStyle = useAnimatedStyle(() => {
    const p = progress.value;
    if (reducedMotion) {
      return {
        opacity: p,
        transform: [
          { translateX: option.dx },
          { translateY: option.dy },
          { scale: pressScale.value },
        ],
      };
    }

    const scale = interpolate(p, [0, 1], [0.5, 1], Extrapolation.CLAMP);
    const opacity = interpolate(p, [0, 0.2, 1], [0, 1, 1], Extrapolation.CLAMP);

    return {
      opacity,
      transform: [
        { translateX: p * option.dx },
        { translateY: p * option.dy },
        { scale: scale * pressScale.value },
      ],
    };
  });

  const animatedLabelStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return { opacity: progress.value };
    }
    return {
      opacity: interpolate(progress.value, [0.5, 0.94], [0, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(progress.value, [0.5, 1], [-5, 0], Extrapolation.CLAMP) },
      ],
    };
  });

  const handlePressIn = () => {
    pressScale.set(
      reducedMotion
        ? withTiming(0.95, { duration: 80 })
        : withSpring(0.93, { damping: 20, stiffness: 340 }),
    );
  };

  const handlePressOut = () => {
    pressScale.set(
      reducedMotion
        ? withTiming(1, { duration: 80 })
        : withSpring(1, { damping: 18, stiffness: 300 }),
    );
  };

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[
        {
          position: 'absolute',
          top: (ANCHOR_SIZE - option.circleSize) / 2,
          left: (ANCHOR_SIZE - ITEM_HIT_WIDTH) / 2,
          width: ITEM_HIT_WIDTH,
          alignItems: 'center',
        },
        animatedContainerStyle,
      ]}
    >
      <Pressable
        onPress={() => {
          triggerSelectionHaptic();
          onSelect(option.route);
        }}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={!visible}
        focusable={visible}
        accessibilityRole="button"
        accessibilityLabel={`${option.label}. ${option.accessibilityDescription}`}
        className="items-center"
      >
        <View
          className={`items-center justify-center rounded-pill ${
            option.isPrimary ? 'bg-accent-lime' : 'border border-border-subtle bg-surface'
          }`}
          style={{ width: option.circleSize, height: option.circleSize }}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          {option.icon}
        </View>
        <Animated.View
          style={animatedLabelStyle}
          className="mt-1.5 rounded-pill border border-border-subtle bg-surface-secondary px-2.5 py-1"
        >
          <Text
            className="text-[11px] font-semibold leading-[14px] tracking-[0.33px] text-ink-primary"
            numberOfLines={1}
          >
            {option.label}
          </Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

/**
 * In-tree absolute overlay hosting the single Scan QR trigger button (no duplicate X button)
 * and the 3 radial fan-out items so frame 0 renders instantly with zero mount stutter.
 */
export function ScanHubModal({
  visible,
  onToggle,
  onClose,
  onSelect,
  bottomOffset,
}: ScanHubModalProps) {
  const reducedMotion = useReducedMotion();
  const hasMounted = useSharedValue(0);

  const backdropProgress = useSharedValue(0);
  const scanPressScale = useSharedValue(1);
  const hubScaleX = useSharedValue(1);
  const hubScaleY = useSharedValue(1);
  const hubOffsetX = useSharedValue(0);
  const hubOffsetY = useSharedValue(0);

  const item0Progress = useSharedValue(0);
  const item1Progress = useSharedValue(0);
  const item2Progress = useSharedValue(0);
  const itemProgressList = [item0Progress, item1Progress, item2Progress];

  useEffect(() => {
    if (hasMounted.value === 0) {
      hasMounted.value = 1;
      if (!visible) {
        return;
      }
    }

    if (visible) {
      if (reducedMotion) {
        backdropProgress.value = withTiming(1, { duration: 100 });
        item0Progress.value = withTiming(1, { duration: 100 });
        item1Progress.value = withTiming(1, { duration: 100 });
        item2Progress.value = withTiming(1, { duration: 100 });
        hubScaleX.value = 1;
        hubScaleY.value = 1;
        hubOffsetX.value = 0;
        hubOffsetY.value = 0;
      } else {
        backdropProgress.value = withTiming(1, {
          duration: 220,
          easing: Easing.out(Easing.cubic),
        });

        // Fan-out: left -> center -> right
        item0Progress.value = withDelay(0, withSpring(1, SPRING_OPEN_CONFIG));
        item1Progress.value = withDelay(OPEN_STAGGER_MS, withSpring(1, SPRING_OPEN_CONFIG));
        item2Progress.value = withDelay(OPEN_STAGGER_MS * 2, withSpring(1, SPRING_OPEN_CONFIG));

        // Scan QR button pulses in liquid recoil as each icon launches (0ms, 100ms, 200ms)
        hubScaleX.value = withSequence(
          withTiming(1.14, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(1, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(0.89, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(1, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(1.14, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withSpring(1, TWITCH_SETTLE_SPRING),
        );
        hubScaleY.value = withSequence(
          withTiming(0.89, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(1, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(1.15, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(1, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(0.89, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withSpring(1, TWITCH_SETTLE_SPRING),
        );
        hubOffsetX.value = withSequence(
          withTiming(-3, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(0, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(0, { duration: OPEN_STAGGER_MS }),
          withTiming(3, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withSpring(0, TWITCH_SETTLE_SPRING),
        );
        hubOffsetY.value = withSequence(
          withTiming(-1.5, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(0, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(-3.5, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(0, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(-1.5, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withSpring(0, TWITCH_SETTLE_SPRING),
        );
      }
    } else if (reducedMotion) {
      backdropProgress.value = withTiming(0, { duration: 100 });
      item0Progress.value = withTiming(0, { duration: 100 });
      item1Progress.value = withTiming(0, { duration: 100 });
      item2Progress.value = withTiming(0, { duration: 100 });
      hubScaleX.value = 1;
      hubScaleY.value = 1;
      hubOffsetX.value = 0;
      hubOffsetY.value = 0;
    } else {
      // Reverse stagger on close: right -> center -> left (0ms, 100ms, 200ms)
      item2Progress.value = withDelay(
        0,
        withTiming(0, { duration: CLOSE_DURATION_MS, easing: CLOSE_EASING }),
      );
      item1Progress.value = withDelay(
        CLOSE_STAGGER_MS,
        withTiming(0, { duration: CLOSE_DURATION_MS, easing: CLOSE_EASING }),
      );
      item0Progress.value = withDelay(
        CLOSE_STAGGER_MS * 2,
        withTiming(0, { duration: CLOSE_DURATION_MS, easing: CLOSE_EASING }),
      );

      // Scan QR button pulses as each returning icon lands inside (210ms, 310ms, 410ms)
      hubScaleX.value = withDelay(
        CLOSE_IMPACT_DELAY_MS,
        withSequence(
          withTiming(1.14, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(1, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(1.16, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(1, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(1.14, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withSpring(1, TWITCH_SETTLE_SPRING),
        ),
      );
      hubScaleY.value = withDelay(
        CLOSE_IMPACT_DELAY_MS,
        withSequence(
          withTiming(0.89, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(1, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(0.87, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(1, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(0.89, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withSpring(1, TWITCH_SETTLE_SPRING),
        ),
      );
      hubOffsetX.value = withDelay(
        CLOSE_IMPACT_DELAY_MS,
        withSequence(
          withTiming(3, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(0, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(0, { duration: CLOSE_STAGGER_MS }),
          withTiming(-3, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withSpring(0, TWITCH_SETTLE_SPRING),
        ),
      );
      hubOffsetY.value = withDelay(
        CLOSE_IMPACT_DELAY_MS,
        withSequence(
          withTiming(1.5, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(0, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(3.5, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withTiming(0, { duration: TWITCH_RELAX_MS, easing: TWITCH_RELAX_EASING }),
          withTiming(1.5, { duration: TWITCH_KICK_MS, easing: TWITCH_KICK_EASING }),
          withSpring(0, TWITCH_SETTLE_SPRING),
        ),
      );

      backdropProgress.value = withDelay(
        CLOSE_STAGGER_MS * 2,
        withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) }),
      );
    }
  }, [
    visible,
    reducedMotion,
    hasMounted,
    backdropProgress,
    item0Progress,
    item1Progress,
    item2Progress,
    hubScaleX,
    hubScaleY,
    hubOffsetX,
    hubOffsetY,
  ]);

  // Web Escape key dismissal (R-32)
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  // Android hardware back dismissal
  useEffect(() => {
    if (!visible || Platform.OS !== 'android') {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [visible, onClose]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropProgress.value,
  }));

  const scanButtonLiquidStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        transform: [{ scale: scanPressScale.value }],
      };
    }
    return {
      transform: [
        { translateX: hubOffsetX.value },
        { translateY: hubOffsetY.value },
        { scaleX: hubScaleX.value * scanPressScale.value },
        { scaleY: hubScaleY.value * scanPressScale.value },
      ],
    };
  });

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 50,
      }}
    >
      <Animated.View
        pointerEvents={visible ? 'auto' : 'none'}
        importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!visible}
        style={[
          {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(17, 26, 20, 0.80)',
          },
          backdropStyle,
        ]}
      >
        <Pressable
          className="flex-1"
          onPress={onClose}
          disabled={!visible}
          focusable={false}
          accessibilityRole="button"
          accessibilityLabel="Close scan menu backdrop"
        />
      </Animated.View>

      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: bottomOffset + 6,
          alignItems: 'center',
        }}
      >
        <View
          pointerEvents="box-none"
          className="w-full max-w-[480px] items-center justify-center"
        >
          <View
            pointerEvents="box-none"
            style={{ width: ANCHOR_SIZE, height: ANCHOR_SIZE }}
          >
            <View
              pointerEvents={visible ? 'auto' : 'none'}
              importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
              accessibilityElementsHidden={!visible}
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
              }}
            >
              {RADIAL_OPTIONS.map((option, index) => (
                <RadialFanItem
                  key={option.route}
                  option={option}
                  progress={itemProgressList[index]!}
                  visible={visible}
                  reducedMotion={reducedMotion}
                  onSelect={onSelect}
                />
              ))}
            </View>

            <Animated.View style={scanButtonLiquidStyle}>
              <Pressable
                onPress={() => {
                  triggerImpactHaptic('light');
                  onToggle();
                }}
                onPressIn={() => {
                  scanPressScale.set(
                    reducedMotion
                      ? withTiming(0.95, { duration: 70 })
                      : withSpring(0.9, { damping: 20, stiffness: 340 }),
                  );
                }}
                onPressOut={() => {
                  scanPressScale.set(
                    reducedMotion
                      ? withTiming(1, { duration: 70 })
                      : withSpring(1, { damping: 18, stiffness: 300 }),
                  );
                }}
                accessibilityRole="button"
                accessibilityLabel={visible ? 'Close Scan Hub' : 'Open Scan Hub'}
                accessibilityState={{ expanded: visible }}
                className="h-[52px] w-[52px] items-center justify-center rounded-pill bg-accent-lime"
              >
                <ScanLine
                  size={24}
                  color={DARK_FOREST_COLORS.text.onLime}
                  strokeWidth={ICON_STROKE_WIDTH}
                />
              </Pressable>
            </Animated.View>
          </View>
        </View>
      </View>
    </View>
  );
}
