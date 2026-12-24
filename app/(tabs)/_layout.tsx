import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { Home, ScanLine, Target, User, Users } from 'lucide-react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { ScanHubModal, type ScanDestination } from '@/components/navigation/ScanHubModal';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';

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

interface DarkForestTabBarProps extends BottomTabBarProps {
  onOpenScan: () => void;
}

function DarkForestTabBar({ state, emitter, navigateToTab, insets, onOpenScan }: DarkForestTabBarProps) {
  const activeRouteName = state.routes[state.index]?.name;

  const renderTabButton = (item: TabItemConfig) => {
    const isFocused = activeRouteName === item.routeName;
    const iconColor = isFocused
      ? DARK_FOREST_COLORS.accent.lime
      : DARK_FOREST_COLORS.text.secondary;

    const handlePress = () => {
      const route = state.routes.find((r) => r.name === item.routeName);
      if (!route) return;
      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!isFocused && !event.defaultPrevented) {
        navigateToTab(route.key);
      }
    };

    return (
      <Pressable
        key={item.routeName}
        onPress={handlePress}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: isFocused }}
        className="min-h-[48px] flex-1 items-center justify-center gap-1"
        style={({ pressed }) => (pressed ? { opacity: 0.78 } : undefined)}
      >
        <View accessibilityElementsHidden importantForAccessibility="no">
          {item.renderIcon(iconColor)}
        </View>
        <Text
          className={`text-[11px] leading-[14px] tracking-[0.33px] ${
            isFocused ? 'font-semibold text-ink-primary' : 'font-medium text-ink-secondary'
          }`}
        >
          {item.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      className="border-t border-surface bg-tab-bar"
      style={{ paddingBottom: Math.max(insets.bottom, 8) }}
    >
      <View
        className="w-full max-w-[480px] flex-row items-center self-center px-2"
        style={{ height: 64 }}
      >
        {LEFT_TABS.map(renderTabButton)}

        <View className="flex-1 items-center justify-center">
          <Pressable
            onPress={onOpenScan}
            accessibilityRole="button"
            accessibilityLabel="Open Scan Hub"
            className="h-[52px] w-[52px] items-center justify-center rounded-pill bg-accent-lime"
            style={({ pressed }) => (pressed ? { opacity: 0.86, transform: [{ scale: 0.96 }] } : undefined)}
          >
            <ScanLine
              size={24}
              color={DARK_FOREST_COLORS.text.onLime}
              strokeWidth={ICON_STROKE_WIDTH}
            />
          </Pressable>
        </View>

        {RIGHT_TABS.map(renderTabButton)}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const router = useRouter();
  const [scanOpen, setScanOpen] = useState(false);

  const handleSelectScan = (route: ScanDestination) => {
    setScanOpen(false);
    router.push(route);
  };

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: DARK_FOREST_COLORS.bg.canvas },
        }}
        tabBar={(props) => <DarkForestTabBar {...props} onOpenScan={() => setScanOpen(true)} />}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="goals" options={{ title: 'Goals' }} />
        <Tabs.Screen name="friends" options={{ title: 'Friends' }} />
        <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
      </Tabs>
      <ScanHubModal
        visible={scanOpen}
        onClose={() => setScanOpen(false)}
        onSelect={handleSelectScan}
      />
    </>
  );
}
