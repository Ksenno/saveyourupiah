import '../global.css';

import React, { useEffect } from 'react';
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
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/hooks/useAuth';
import { queryClient } from '@/lib/queryClient';
import { DARK_FOREST_COLORS, FONT_FAMILIES } from '@/theme/tokens';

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
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              contentStyle: { backgroundColor: DARK_FOREST_COLORS.bg.canvas },
              headerStyle: { backgroundColor: DARK_FOREST_COLORS.bg.canvas },
              headerTintColor: DARK_FOREST_COLORS.text.primary,
              headerShadowVisible: false,
              headerTitleStyle: {
                fontFamily: FONT_FAMILIES.display,
                fontSize: 17,
              },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="scan/receipt" options={{ title: 'Snap-to-Split' }} />
            <Stack.Screen name="scan/assign/[ref]" options={{ title: 'Assign Orders' }} />
            <Stack.Screen name="scan/friend-qr" options={{ title: 'Scan Friend QR' }} />
            <Stack.Screen name="scan/transfer-proof" options={{ title: 'Transfer Proof' }} />
            <Stack.Screen name="goals/new" options={{ title: 'Create Shared Goal' }} />
            <Stack.Screen name="goals/[id]" options={{ title: 'Shared Goal' }} />
            <Stack.Screen name="bill/[token]" options={{ headerShown: false }} />
          </Stack>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
