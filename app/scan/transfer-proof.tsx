import React from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusPill } from '@/components/ui/StatusPill';

export default function ScanTransferProofScreen() {
  const router = useRouter();

  return (
    <ScreenContainer edges={[]} bottomPadding={40}>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            Transfer Proof
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Attach bank or e-wallet receipts to a Treasurer goal
          </Text>
        </View>

        {/* // TODO: wire upload proof to Supabase Storage & goal_contributions */}
        <Card variant="secondary" className="gap-3">
          <StatusPill label="Coming soon" tone="sky" />
          <Text className="text-[15px] font-medium leading-[22px] text-ink-primary">
            Create a Treasurer goal first
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Transfer proofs attach to an active Treasurer shared goal so the treasurer can verify
            and confirm deposits in real time.
          </Text>
        </Card>

        <Button
          label="Create Shared Goal"
          variant="lime"
          fullWidth
          onPress={() => router.push('/goals/new')}
        />
      </View>
    </ScreenContainer>
  );
}
