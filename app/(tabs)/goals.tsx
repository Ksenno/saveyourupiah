import React from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card } from '@/components/ui/Card';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard } from '@/components/ui/StateBlocks';
import { StatusPill } from '@/components/ui/StatusPill';

export default function GoalsScreen() {
  const router = useRouter();

  return (
    <ScreenContainer>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            Shared Goals
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Track group savings with zero custody of funds
          </Text>
        </View>

        <EmptyStateCard
          title="No shared goals yet"
          description="No shared goals yet. Start a Treasurer pot or a self-managed group goal."
          primaryActionLabel="Create Shared Goal"
          primaryVariant="lime"
          onPrimaryAction={() => router.push('/goals/new')}
        />

        <View className="gap-2.5">
          <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
            Supported Modes
          </Text>
          <Card variant="secondary" className="gap-2">
            <StatusPill label="Treasurer Mode" tone="sky" />
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              One member collects funds and confirms transfer proofs in real time.
            </Text>
          </Card>
          <Card variant="secondary" className="gap-2">
            <StatusPill label="Self-Managed" tone="darkSky" />
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              Each member saves in their own account and logs deposits for group accountability.
            </Text>
          </Card>
        </View>
      </View>
    </ScreenContainer>
  );
}
