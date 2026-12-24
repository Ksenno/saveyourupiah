import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { EmptyStateCard } from '@/components/ui/StateBlocks';

export default function FriendsScreen() {
  const router = useRouter();
  const [showQrPreview, setShowQrPreview] = useState(false);

  return (
    <ScreenContainer>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="text-[28px] font-semibold leading-[34px] tracking-[-0.56px] text-ink-primary">
            Friends
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Build your circle for faster splits and shared goals
          </Text>
        </View>

        {showQrPreview ? (
          <Card variant="focalLime" className="gap-4">
            <View className="gap-1">
              <Text className="text-[18px] font-semibold leading-[24px] text-ink-on-lime">
                Scan to Add Friend
              </Text>
              <Text className="text-[13px] font-normal leading-[18px] text-ink-on-lime-muted">
                Personal profile QR codes activate once you sign in with Supabase Auth.
              </Text>
            </View>
            <View className="self-start">
              <Button
                label="Hide QR"
                variant="forest"
                size="compact"
                onPress={() => setShowQrPreview(false)}
              />
            </View>
          </Card>
        ) : (
          <EmptyStateCard
            title="Your circle is empty"
            description="Your circle is empty. Share your QR code or add a friend by username."
            primaryActionLabel="Show My QR"
            primaryVariant="lime"
            onPrimaryAction={() => setShowQrPreview(true)}
            secondaryActionLabel="Scan Friend QR"
            onSecondaryAction={() => router.push('/scan/friend-qr')}
          />
        )}

        {showQrPreview ? (
          <Button
            label="Scan Friend QR"
            variant="white"
            fullWidth
            onPress={() => router.push('/scan/friend-qr')}
          />
        ) : null}
      </View>
    </ScreenContainer>
  );
}
