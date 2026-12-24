import '../global.css';

import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/hooks/useAuth';
import { queryClient } from '@/lib/queryClient';
import { DARK_FOREST_COLORS } from '@/theme/tokens';

export default function RootLayout() {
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
                fontWeight: '600',
                fontSize: 17,
              },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="scan/receipt" options={{ title: 'Snap-to-Split' }} />
            <Stack.Screen name="scan/friend-qr" options={{ title: 'Scan Friend QR' }} />
            <Stack.Screen name="scan/transfer-proof" options={{ title: 'Transfer Proof' }} />
            <Stack.Screen name="goals/new" options={{ title: 'Create Shared Goal' }} />
            <Stack.Screen name="bill/[token]" options={{ headerShown: false }} />
          </Stack>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
