import React from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard } from '@/components/ui/StateBlocks';

export default function HomeScreen() {
  const router = useRouter();

  return (
    <ScreenContainer>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            Home
          </Text>
          <Text className="font-display text-[13px] leading-[18px] text-ink-secondary">
            saveyourupiah
          </Text>
        </View>

        <FadeInEntrance delay={0}>
          <EmptyStateCard
            title="No split bills yet"
            description="No split bills yet. Tap Scan below to split your first receipt."
            primaryActionLabel="Scan Receipt"
            primaryVariant="lime"
            onPrimaryAction={() => router.push('/scan/receipt')}
          />
        </FadeInEntrance>

        <FadeInEntrance delay={80} className="gap-3">
          <Text className="font-display text-[18px] leading-[24px] tracking-[-0.18px] text-ink-primary">
            Active Shared Goals
          </Text>
          <Card variant="secondary" className="gap-3.5">
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              No active shared goals yet. Start a Treasurer pot or track personal savings with your
              circle.
            </Text>
            <Button
              label="Open Shared Goals"
              variant="white"
              onPress={() => router.push('/(tabs)/goals')}
              fullWidth
            />
          </Card>
        </FadeInEntrance>
      </View>
    </ScreenContainer>
  );
}
