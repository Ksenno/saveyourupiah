import React, { useCallback, useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, Pressable, Text, View } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { Home, Target, User, Users } from 'lucide-react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScanHubModal, type ScanDestination } from '@/components/navigation/ScanHubModal';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { triggerSelectionHaptic } from '@/utils/haptics';

interface TabItemConfig {
  routeName: 'index' | 'goals' | 'friends' | 'profile';
  label: string;
  renderIcon: (color: string) => React.ReactNode;
}

const LEFT_TABS: TabItemConfig[] = [
  {
    routeName: 'index',
    label: 'Home',
    renderIcon: (color) => <Home size={22} color={color} strokeWidth={ICON_STROKE_WIDTH} />,
  },
  {
    routeName: 'goals',
    label: 'Goals',
    renderIcon: (color) => <Target size={22} color={color} strokeWidth={ICON_STROKE_WIDTH} />,
  },
];

const RIGHT_TABS: TabItemConfig[] = [
  {
    routeName: 'friends',
    label: 'Friends',
    renderIcon: (color) => <Users size={22} color={color} strokeWidth={ICON_STROKE_WIDTH} />,
  },
  {
    routeName: 'profile',
    label: 'Profile',
    renderIcon: (color) => <User size={22} color={color} strokeWidth={ICON_STROKE_WIDTH} />,
  },
];

const SLOT_INDEX_BY_ROUTE: Record<TabItemConfig['routeName'], number> = {
  index: 0,
  goals: 1,
  friends: 3,
  profile: 4,
};

const TAB_BAR_HORIZONTAL_PADDING = 8;
const TAB_BAR_SLOT_COUNT = 5;
const INDICATOR_WIDTH = 32;
const INDICATOR_HEIGHT = 3;
const SPOTLIGHT_WIDTH = 96;
const SPOTLIGHT_BEAM_HEIGHT = 64;

const INDICATOR_SPRING = {
  damping: 20,
  stiffness: 260,
  mass: 0.8,
} as const;

interface TabButtonProps {
  item: TabItemConfig;
  isFocused: boolean;
  reducedMotion: boolean;
  onPress: () => void;
}

function TabButton({ item, isFocused, reducedMotion, onPress }: TabButtonProps) {
  const pressScale = useSharedValue(1);
  const focusLift = useSharedValue(isFocused ? 1 : 0);

  useEffect(() => {
    focusLift.value = reducedMotion
      ? withTiming(isFocused ? 1 : 0, { duration: 80 })
      : withSpring(isFocused ? 1 : 0, { damping: 20, stiffness: 280, mass: 0.7 });
  }, [isFocused, reducedMotion, focusLift]);

  const iconWrapperStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: reducedMotion ? 0 : interpolate(focusLift.value, [0, 1], [0, -1.5]) },
      { scale: pressScale.value },
    ],
  }));

  const iconColor = isFocused
    ? DARK_FOREST_COLORS.accent.lime
    : DARK_FOREST_COLORS.text.secondary;

  const handlePressIn = () => {
    pressScale.set(
      reducedMotion
        ? withTiming(0.95, { duration: 70 })
        : withSpring(0.92, { damping: 20, stiffness: 360 }),
    );
  };

  const handlePressOut = () => {
    pressScale.set(
      reducedMotion
        ? withTiming(1, { duration: 70 })
        : withSpring(1, { damping: 18, stiffness: 320 }),
    );
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: isFocused }}
      className="min-h-[48px] flex-1 items-center justify-center gap-1"
    >
      <Animated.View
        style={iconWrapperStyle}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {item.renderIcon(iconColor)}
      </Animated.View>
      <Text
        className={`text-[11px] leading-[14px] tracking-[0.33px] ${
          isFocused ? 'font-semibold text-ink-primary' : 'font-medium text-ink-secondary'
        }`}
      >
        {item.label}
      </Text>
    </Pressable>
  );
}

interface DarkForestTabBarProps extends BottomTabBarProps {
  bottomOffset: number;
  scanOpen: boolean;
}

const DarkForestTabBar = React.memo(function DarkForestTabBar({
  state,
  emitter,
  navigateToTab,
  bottomOffset,
  scanOpen,
}: DarkForestTabBarProps) {
  const reducedMotion = useReducedMotion();
  const [barWidth, setBarWidth] = useState(0);
  const indicatorInitialized = useRef(false);

  const indicatorX = useSharedValue(0);
  const scanOpenProgress = useSharedValue(scanOpen ? 1 : 0);

  const activeRouteName = state.routes[state.index]?.name as
    | TabItemConfig['routeName']
    | undefined;
  const activeSlotIndex =
    activeRouteName && activeRouteName in SLOT_INDEX_BY_ROUTE
      ? SLOT_INDEX_BY_ROUTE[activeRouteName]
      : 0;

  useEffect(() => {
    if (barWidth <= 0) {
      return;
    }
    const innerWidth = barWidth - TAB_BAR_HORIZONTAL_PADDING * 2;
    const slotWidth = innerWidth / TAB_BAR_SLOT_COUNT;
    const targetX =
      TAB_BAR_HORIZONTAL_PADDING + activeSlotIndex * slotWidth + (slotWidth - SPOTLIGHT_WIDTH) / 2;

    if (!indicatorInitialized.current) {
      indicatorInitialized.current = true;
      indicatorX.value = targetX;
      return;
    }

    indicatorX.value = reducedMotion
      ? withTiming(targetX, { duration: 80 })
      : withSpring(targetX, INDICATOR_SPRING);
  }, [barWidth, activeSlotIndex, reducedMotion, indicatorX]);

  useEffect(() => {
    scanOpenProgress.value = withTiming(scanOpen ? 1 : 0, {
      duration: reducedMotion ? 100 : 150,
    });
  }, [scanOpen, reducedMotion, scanOpenProgress]);

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: barWidth > 0 ? 1 : 0,
    transform: [{ translateX: indicatorX.value }],
  }));

  const spotlightBeamStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scanOpenProgress.value, [0, 1], [1, 0.25]),
  }));

  const handleRowLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && nextWidth !== barWidth) {
      setBarWidth(nextWidth);
    }
  };

  const renderTabButton = (item: TabItemConfig) => {
    const isFocused = activeRouteName === item.routeName;

    const handlePress = () => {
      const route = state.routes.find((r) => r.name === item.routeName);
      if (!route) return;
      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!isFocused && !event.defaultPrevented) {
        triggerSelectionHaptic();
        navigateToTab(route.key);
      }
    };

    return (
      <TabButton
        key={item.routeName}
        item={item}
        isFocused={isFocused}
        reducedMotion={reducedMotion}
        onPress={handlePress}
      />
    );
  };

  return (
    <View
      className="border-t border-surface bg-tab-bar"
      style={{ paddingBottom: bottomOffset }}
    >
      <View
        onLayout={handleRowLayout}
        className="w-full max-w-[480px] flex-row items-center self-center"
        style={{ height: 64, paddingHorizontal: TAB_BAR_HORIZONTAL_PADDING, overflow: 'hidden' }}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              top: 0,
              left: 0,
              width: SPOTLIGHT_WIDTH,
              height: SPOTLIGHT_BEAM_HEIGHT,
              alignItems: 'center',
            },
            indicatorStyle,
          ]}
        >
          <Animated.View
            style={[
              {
                position: 'absolute',
                top: 0,
                left: 0,
                width: SPOTLIGHT_WIDTH,
                height: SPOTLIGHT_BEAM_HEIGHT,
              },
              spotlightBeamStyle,
            ]}
          >
            <Svg
              width={SPOTLIGHT_WIDTH}
              height={SPOTLIGHT_BEAM_HEIGHT}
              viewBox="0 0 100 48"
              preserveAspectRatio="none"
            >
              <Defs>
                <RadialGradient
                  id="tabSpotlightWash"
                  cx="50"
                  cy="0"
                  r="50"
                  gradientUnits="userSpaceOnUse"
                >
                  <Stop offset="0%" stopColor={DARK_FOREST_COLORS.accent.lime} stopOpacity="0.22" />
                  <Stop offset="36%" stopColor={DARK_FOREST_COLORS.accent.lime} stopOpacity="0.11" />
                  <Stop offset="68%" stopColor={DARK_FOREST_COLORS.accent.lime} stopOpacity="0.03" />
                  <Stop offset="100%" stopColor={DARK_FOREST_COLORS.accent.lime} stopOpacity="0" />
                </RadialGradient>
                <RadialGradient
                  id="tabSpotlightCore"
                  cx="50"
                  cy="0"
                  r="28"
                  gradientUnits="userSpaceOnUse"
                >
                  <Stop offset="0%" stopColor={DARK_FOREST_COLORS.accent.lime} stopOpacity="0.30" />
                  <Stop offset="50%" stopColor={DARK_FOREST_COLORS.accent.lime} stopOpacity="0.10" />
                  <Stop offset="100%" stopColor={DARK_FOREST_COLORS.accent.lime} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="100" height="48" fill="url(#tabSpotlightWash)" />
              <Rect x="0" y="0" width="100" height="48" fill="url(#tabSpotlightCore)" />
            </Svg>
          </Animated.View>
          <View
            style={{
              width: INDICATOR_WIDTH,
              height: INDICATOR_HEIGHT,
              borderBottomLeftRadius: 3,
              borderBottomRightRadius: 3,
              backgroundColor: DARK_FOREST_COLORS.accent.lime,
            }}
          />
        </Animated.View>

        {LEFT_TABS.map(renderTabButton)}

        {/* Layout spacer for the single Scan QR trigger rendered in ScanHubModal */}
        <View className="flex-1" pointerEvents="none" />

        {RIGHT_TABS.map(renderTabButton)}
      </View>
    </View>
  );
});

export default function TabsLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [scanOpen, setScanOpen] = useState(false);

  const bottomOffset = Math.max(insets.bottom, 8);

  const handleToggleScan = useCallback(() => {
    setScanOpen((prev) => !prev);
  }, []);

  const handleCloseScan = useCallback(() => {
    setScanOpen(false);
  }, []);

  const handleSelectScan = useCallback(
    (route: ScanDestination) => {
      setScanOpen(false);
      router.push(route);
    },
    [router],
  );

  const renderTabBar = useCallback(
    (props: BottomTabBarProps) => (
      <DarkForestTabBar {...props} bottomOffset={bottomOffset} scanOpen={scanOpen} />
    ),
    [bottomOffset, scanOpen],
  );

  return (
    <View className="flex-1">
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: DARK_FOREST_COLORS.bg.canvas },
        }}
        tabBar={renderTabBar}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="goals" options={{ title: 'Goals' }} />
        <Tabs.Screen name="friends" options={{ title: 'Friends' }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      </Tabs>
      <ScanHubModal
        visible={scanOpen}
        onToggle={handleToggleScan}
        onClose={handleCloseScan}
        onSelect={handleSelectScan}
        bottomOffset={bottomOffset}
      />
    </View>
  );
}
