import React from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusPill } from '@/components/ui/StatusPill';

export default function ScanFriendQrScreen() {
  const router = useRouter();

  return (
    <ScreenContainer edges={[]} bottomPadding={40}>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="font-display-bold text-[28px] leading-[34px] tracking-[-0.56px] text-ink-primary">
            Scan Friend QR
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Add people directly into your saveyourupiah circle
          </Text>
        </View>

        {/* // TODO: connect camera QR scanner with Supabase friendships table */}
        <Card variant="secondary" className="gap-3">
          <StatusPill label="Coming soon" tone="sky" />
          <Text className="text-[15px] font-medium leading-[22px] text-ink-primary">
            QR scanner activates with Auth & Friends
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Once Supabase Auth is connected, scanning a friend QR sends an instant circle request.
            Quick split bills still work with guest nicknames without adding friends.
          </Text>
        </Card>

        <Button
          label="Go to Friends"
          variant="white"
          fullWidth
          onPress={() => router.replace('/(tabs)/friends')}
        />
      </View>
    </ScreenContainer>
  );
}
