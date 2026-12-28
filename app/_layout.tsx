import '../global.css';

import React, { useEffect } from 'react';
import { Platform, Pressable, Text } from 'react-native';
import {
  ChakraPetch_500Medium,
  ChakraPetch_600SemiBold,
  ChakraPetch_700Bold,
} from '@expo-google-fonts/chakra-petch';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { GlassView } from 'expo-glass-effect';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft } from 'lucide-react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/hooks/useAuth';
import { queryClient } from '@/lib/queryClient';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { DARK_FOREST_COLORS, FONT_FAMILIES } from '@/theme/tokens';
import { triggerSelectionHaptic } from '@/utils/haptics';

const SAVE_YOUR_UPIAH_NAV_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: DARK_FOREST_COLORS.accent.lime,
    background: DARK_FOREST_COLORS.bg.canvas,
    card: DARK_FOREST_COLORS.bg.canvas,
    text: DARK_FOREST_COLORS.text.primary,
    border: DARK_FOREST_COLORS.border.subtle,
    notification: DARK_FOREST_COLORS.accent.lime,
  },
};

function SaveYourUpiahGlassBackButton({ onPress }: { onPress: () => void }) {
  return (
    <GlassView
      glassEffectStyle="regular"
      tintColor={DARK_FOREST_COLORS.bg.surface}
      isInteractive
      colorScheme="dark"
      style={{
        borderRadius: 999,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'rgba(232, 255, 64, 0.28)',
      }}
    >
      <Pressable
        onPress={() => {
          triggerSelectionHaptic();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={8}
        style={{
          minHeight: 36,
          paddingLeft: 10,
          paddingRight: 14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 3,
        }}
      >
        <ChevronLeft size={17} color={DARK_FOREST_COLORS.accent.lime} strokeWidth={2.4} />
        <Text
          style={{
            color: DARK_FOREST_COLORS.accent.lime,
            fontFamily: FONT_FAMILIES.sansSemiBold,
            fontSize: 15,
            lineHeight: 18,
          }}
        >
          Back
        </Text>
      </Pressable>
    </GlassView>
  );
}

SplashScreen.preventAutoHideAsync().catch(() => {
  // Ignore if splash screen is already controlled or unsupported on web
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    [FONT_FAMILIES.displayLight]: require('../assets/fonts/NeueMachina-Light.otf'),
    [FONT_FAMILIES.display]: require('../assets/fonts/NeueMachina-Regular.otf'),
    [FONT_FAMILIES.displayBold]: require('../assets/fonts/NeueMachina-Ultrabold.otf'),
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    ChakraPetch_500Medium,
    ChakraPetch_600SemiBold,
    ChakraPetch_700Bold,
  });

  useEffect(() => {
    void usePreferencesStore.getState().hydrate();
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ThemeProvider value={SAVE_YOUR_UPIAH_NAV_THEME}>
            <StatusBar style="light" />
            <Stack
              screenOptions={({ navigation }) => ({
                contentStyle: { backgroundColor: DARK_FOREST_COLORS.bg.canvas },
                headerStyle: { backgroundColor: DARK_FOREST_COLORS.bg.canvas },
                headerTintColor: DARK_FOREST_COLORS.accent.lime,
                headerUserInterfaceStyle: 'dark',
                headerShadowVisible: false,
                gestureEnabled: true,
                headerBackVisible: Platform.OS !== 'ios',
                headerBackTitleStyle: {
                  fontFamily: FONT_FAMILIES.sansSemiBold,
                  fontSize: 15,
                },
                headerTitleStyle: {
                  fontFamily: FONT_FAMILIES.display,
                  fontSize: 17,
                  color: DARK_FOREST_COLORS.text.primary,
                },
                ...(Platform.OS === 'ios'
                  ? {
                      unstable_headerLeftItems: ({ canGoBack }) =>
                        canGoBack
                          ? [
                              {
                                type: 'custom' as const,
                                hidesSharedBackground: true,
                                element: (
                                  <SaveYourUpiahGlassBackButton
                                    onPress={() => navigation.goBack()}
                                  />
                                ),
                              },
                            ]
                          : [],
                    }
                  : {}),
              })}
            >
              <Stack.Screen
                name="(tabs)"
                options={{
                  headerShown: false,
                  title: 'Back',
                  headerBackTitle: 'Back',
                }}
              />
              <Stack.Screen name="scan/receipt" options={{ title: 'Snap-to-Split' }} />
              <Stack.Screen name="scan/assign/[ref]" options={{ title: 'Assign Orders' }} />
              <Stack.Screen name="scan/friend-qr" options={{ title: 'Scan Friend QR' }} />
              <Stack.Screen name="scan/transfer-proof" options={{ title: 'Transfer Proof' }} />
              <Stack.Screen name="goals/new" options={{ title: 'Create Shared Goal' }} />
              <Stack.Screen name="goals/[id]" options={{ title: 'Shared Goal' }} />
              <Stack.Screen name="settings/index" options={{ title: 'Settings & Preferences' }} />
              <Stack.Screen name="settings/preferences" options={{ title: 'Preferences' }} />
              <Stack.Screen
                name="settings/account-security"
                options={{ title: 'Account & Security' }}
              />
              <Stack.Screen name="settings/account" options={{ title: 'Account' }} />
              <Stack.Screen name="settings/about" options={{ title: 'About' }} />
              <Stack.Screen name="bill/[token]" options={{ headerShown: false }} />
            </Stack>
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
