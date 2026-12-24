import React from 'react';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusPill } from '@/components/ui/StatusPill';

export default function PublicBillScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const rawToken = Array.isArray(params.token) ? params.token[0] : params.token;
  const token = rawToken?.trim() || 'missing-token';

  return (
    <ScreenContainer bottomPadding={48}>
      <View className="gap-6 pt-4">
        <View className="gap-2.5">
          <StatusPill label="Read-Only • No Login Needed" tone="sky" />
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            Shared Bill
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Bill reference: {token}
          </Text>
        </View>

        {/* // TODO: fetch read-only bill payload via Supabase share_token RPC */}
        <Card variant="surface" className="gap-3 p-5">
          <Text className="text-[18px] font-medium leading-[24px] tracking-[-0.18px] text-ink-primary">
            No published bill found for this link yet
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Published split bills will appear here once Supabase sync is connected. Friends can open
            this page without creating an account.
          </Text>
        </Card>

        <Button
          label="Open saveyourupiah Home"
          variant="lime"
          fullWidth
          onPress={() => router.replace('/(tabs)')}
        />
      </View>
    </ScreenContainer>
  );
}
