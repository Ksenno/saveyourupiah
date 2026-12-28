import React, { useEffect, useRef, useState } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { DARK_FOREST_COLORS } from '@/theme/tokens';

export interface AnimatedProgressBarProps {
  percent: number;
  tone?: 'lime' | 'sky';
  height?: number;
  accessibilityLabel?: string;
}

export interface AnimatedAccordionProps {
  expanded: boolean;
  children: React.ReactNode;
  duration?: number;
}

export interface FadeInEntranceProps {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  style?: StyleProp<ViewStyle>;
  className?: string;
}

export interface FlatCelebrationBurstProps {
  triggerKey: number;
}

export interface ConfirmStampProps {
  visible: boolean;
  label?: string;
}

export interface CelebrationParticleSpec {
  id: number;
  dx: number;
  dy: number;
  width: number;
  height: number;
  borderRadius: number;
  color: string;
  initialRotateDeg: number;
  spinDeg: number;
}

export const MAX_ENTRANCE_DELAY_MS = 180;

const PROGRESS_SPRING = {
  damping: 18,
  stiffness: 140,
  mass: 0.9,
} as const;

const ACCORDION_EASING = Easing.bezier(0.25, 1, 0.5, 1);

const STAMP_SPRING = {
  damping: 16,
  stiffness: 280,
  mass: 0.75,
} as const;

const BURST_DURATION_MS = 650;

export const CELEBRATION_PARTICLES: readonly CelebrationParticleSpec[] = [
  {
    id: 0,
    dx: 0,
    dy: -54,
    width: 7,
    height: 7,
    borderRadius: 1,
    color: DARK_FOREST_COLORS.accent.lime,
    initialRotateDeg: 15,
    spinDeg: 110,
  },
  {
    id: 1,
    dx: 42,
    dy: -38,
    width: 11,
    height: 4,
    borderRadius: 999,
    color: DARK_FOREST_COLORS.accent.sky,
    initialRotateDeg: -35,
    spinDeg: 135,
  },
  {
    id: 2,
    dx: 56,
    dy: 2,
    width: 6,
    height: 6,
    borderRadius: 1,
    color: DARK_FOREST_COLORS.accent.lime,
    initialRotateDeg: 45,
    spinDeg: 95,
  },
  {
    id: 3,
    dx: 38,
    dy: 40,
    width: 10,
    height: 4,
    borderRadius: 999,
    color: DARK_FOREST_COLORS.accent.sky,
    initialRotateDeg: 30,
    spinDeg: -120,
  },
  {
    id: 4,
    dx: -2,
    dy: 52,
    width: 7,
    height: 7,
    borderRadius: 1,
    color: DARK_FOREST_COLORS.accent.lime,
    initialRotateDeg: 20,
    spinDeg: -100,
  },
  {
    id: 5,
    dx: -40,
    dy: 38,
    width: 11,
    height: 4,
    borderRadius: 999,
    color: DARK_FOREST_COLORS.accent.sky,
    initialRotateDeg: -40,
    spinDeg: -130,
  },
  {
    id: 6,
    dx: -56,
    dy: -2,
    width: 6,
    height: 6,
    borderRadius: 1,
    color: DARK_FOREST_COLORS.accent.lime,
    initialRotateDeg: 45,
    spinDeg: -90,
  },
  {
    id: 7,
    dx: -42,
    dy: -36,
    width: 10,
    height: 4,
    borderRadius: 999,
    color: DARK_FOREST_COLORS.accent.sky,
    initialRotateDeg: 25,
    spinDeg: 125,
  },
] as const;

export function clampProgressPercent(percent: number): number {
  if (!Number.isFinite(percent)) {
    return 0;
  }
  return Math.max(0, Math.min(100, percent));
}

export function clampEntranceDelay(delay = 0): number {
  if (!Number.isFinite(delay)) {
    return 0;
  }
  return Math.max(0, Math.min(MAX_ENTRANCE_DELAY_MS, delay));
}

export function AnimatedProgressBar({
  percent,
  tone = 'lime',
  height = 8,
  accessibilityLabel,
}: AnimatedProgressBarProps) {
  const reducedMotion = useReducedMotion();
  const clamped = clampProgressPercent(percent);
  const animatedPercent = useSharedValue(reducedMotion ? clamped : 0);

  useEffect(() => {
    if (reducedMotion) {
      animatedPercent.set(withTiming(clamped, { duration: 80 }));
    } else {
      animatedPercent.set(withSpring(clamped, PROGRESS_SPRING));
    }
  }, [clamped, reducedMotion, animatedPercent]);

  const fillStyle = useAnimatedStyle(() => {
    const safeWidth = Math.max(0, Math.min(100, animatedPercent.value));
    return {
      width: `${safeWidth}%`,
    };
  });

  const fillColor =
    tone === 'sky' ? DARK_FOREST_COLORS.accent.sky : DARK_FOREST_COLORS.accent.lime;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped) }}
      className="w-full overflow-hidden rounded-pill bg-surface-secondary"
      style={{ height }}
    >
      <Animated.View
        style={[
          {
            height: '100%',
            borderRadius: 999,
            backgroundColor: fillColor,
          },
          fillStyle,
        ]}
      />
    </View>
  );
}

export function AnimatedAccordion({
  expanded,
  children,
  duration = 240,
}: AnimatedAccordionProps) {
  const reducedMotion = useReducedMotion();
  const [hasEverExpanded, setHasEverExpanded] = useState(expanded);
  if (expanded && !hasEverExpanded) {
    setHasEverExpanded(true);
  }

  const [contentHeight, setContentHeight] = useState(0);
  const hasMeasuredRef = useRef(false);

  const animatedHeight = useSharedValue(0);
  const animatedOpacity = useSharedValue(expanded ? 1 : 0);

  useEffect(() => {
    if (contentHeight <= 0) {
      return;
    }

    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true;
      if (expanded && !reducedMotion) {
        animatedHeight.set(
          withTiming(contentHeight, {
            duration,
            easing: ACCORDION_EASING,
          }),
        );
        animatedOpacity.set(
          withTiming(1, {
            duration: Math.max(120, Math.round(duration * 0.85)),
            easing: ACCORDION_EASING,
          }),
        );
      } else {
        animatedHeight.set(expanded ? contentHeight : 0);
        animatedOpacity.set(expanded ? 1 : 0);
      }
      return;
    }

    const targetHeight = expanded ? contentHeight : 0;
    const targetOpacity = expanded ? 1 : 0;

    if (reducedMotion) {
      animatedHeight.set(targetHeight);
      animatedOpacity.set(withTiming(targetOpacity, { duration: 60 }));
    } else {
      animatedHeight.set(
        withTiming(targetHeight, {
          duration,
          easing: ACCORDION_EASING,
        }),
      );
      animatedOpacity.set(
        withTiming(targetOpacity, {
          duration: Math.max(120, Math.round(duration * 0.85)),
          easing: ACCORDION_EASING,
        }),
      );
    }
  }, [expanded, contentHeight, duration, reducedMotion, animatedHeight, animatedOpacity]);

  const containerStyle = useAnimatedStyle(() => ({
    height: animatedHeight.value,
    opacity: animatedOpacity.value,
  }));

  const handleContentLayout = (event: LayoutChangeEvent) => {
    const measured = Math.ceil(event.nativeEvent.layout.height);
    if (measured > 0 && Math.abs(measured - contentHeight) >= 2) {
      setContentHeight(measured);
    }
  };

  if (!hasEverExpanded) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents={expanded ? 'auto' : 'none'}
      accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
      style={[{ overflow: 'hidden' }, containerStyle]}
    >
      <View
        onLayout={handleContentLayout}
        style={{ position: 'absolute', top: 0, left: 0, right: 0 }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

export function FadeInEntrance({
  children,
  delay = 0,
  distance = 10,
  style,
  className,
}: FadeInEntranceProps) {
  const reducedMotion = useReducedMotion();
  const hasAnimatedRef = useRef(false);
  const opacity = useSharedValue(reducedMotion ? 1 : 0);
  const translateY = useSharedValue(reducedMotion ? 0 : distance);

  useEffect(() => {
    if (hasAnimatedRef.current) {
      return;
    }
    hasAnimatedRef.current = true;

    if (reducedMotion) {
      opacity.set(1);
      translateY.set(0);
      return;
    }

    const clampedDelay = clampEntranceDelay(delay);
    const config = {
      duration: 200,
      easing: Easing.out(Easing.cubic),
    };

    opacity.set(
      clampedDelay > 0 ? withDelay(clampedDelay, withTiming(1, config)) : withTiming(1, config),
    );
    translateY.set(
      clampedDelay > 0 ? withDelay(clampedDelay, withTiming(0, config)) : withTiming(0, config),
    );
  }, [delay, reducedMotion, opacity, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View className={className} style={[animatedStyle, style]}>
      {children}
    </Animated.View>
  );
}

interface BurstParticleProps {
  particle: CelebrationParticleSpec;
  progress: SharedValue<number>;
}

function BurstParticle({ particle, progress }: BurstParticleProps) {
  const particleStyle = useAnimatedStyle(() => {
    const p = progress.value;
    if (p <= 0 || p >= 1) {
      return {
        opacity: 0,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.4 }, { rotate: '0deg' }],
      };
    }

    const opacity = interpolate(p, [0, 0.08, 0.68, 1], [0, 1, 1, 0], Extrapolation.CLAMP);
    const scale = interpolate(p, [0, 0.2, 0.78, 1], [0.45, 1.05, 0.9, 0.5], Extrapolation.CLAMP);
    const rotateDeg = particle.initialRotateDeg + p * particle.spinDeg;

    return {
      opacity,
      transform: [
        { translateX: p * particle.dx },
        { translateY: p * particle.dy },
        { scale },
        { rotate: `${rotateDeg}deg` },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: particle.width,
          height: particle.height,
          borderRadius: particle.borderRadius,
          backgroundColor: particle.color,
        },
        particleStyle,
      ]}
    />
  );
}

export function FlatCelebrationBurst({ triggerKey }: FlatCelebrationBurstProps) {
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const lastTriggerRef = useRef(0);

  useEffect(() => {
    if (reducedMotion || triggerKey <= 0 || triggerKey === lastTriggerRef.current) {
      return;
    }
    lastTriggerRef.current = triggerKey;
    progress.set(
      withSequence(
        withTiming(0, { duration: 0 }),
        withTiming(1, {
          duration: BURST_DURATION_MS,
          easing: Easing.out(Easing.cubic),
        }),
      ),
    );
  }, [triggerKey, reducedMotion, progress]);

  if (reducedMotion) {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
      }}
    >
      {CELEBRATION_PARTICLES.map((particle) => (
        <BurstParticle key={particle.id} particle={particle} progress={progress} />
      ))}
    </View>
  );
}

interface ConfirmStampBadgeProps {
  label: string;
  reducedMotion: boolean;
}

function ConfirmStampBadge({ label, reducedMotion }: ConfirmStampBadgeProps) {
  const scale = useSharedValue(reducedMotion ? 1 : 1.4);
  const rotation = useSharedValue(reducedMotion ? 0 : -4);
  const opacity = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    if (reducedMotion) {
      scale.set(1);
      rotation.set(0);
      opacity.set(1);
      return;
    }
    scale.set(withSpring(1, STAMP_SPRING));
    rotation.set(withSpring(0, STAMP_SPRING));
    opacity.set(withTiming(1, { duration: 140, easing: Easing.out(Easing.cubic) }));
  }, [reducedMotion, scale, rotation, opacity]);

  const stampStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }, { rotate: `${rotation.value}deg` }],
  }));

  return (
    <Animated.View
      accessible
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      accessibilityLabel={label}
      className="self-start rounded-pill bg-accent-lime px-3 py-1"
      style={stampStyle}
    >
      <Text className="font-sans-bold text-[11px] leading-[14px] tracking-[0.33px] text-ink-on-lime">
        {label}
      </Text>
    </Animated.View>
  );
}

export function ConfirmStamp({ visible, label = 'Confirmed' }: ConfirmStampProps) {
  const reducedMotion = useReducedMotion();

  if (!visible) {
    return null;
  }

  return <ConfirmStampBadge label={label} reducedMotion={reducedMotion} />;
}
