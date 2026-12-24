import React from 'react';
import { Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Card } from '@/components/ui/Card';
import { InitialAvatar } from '@/components/ui/InitialAvatar';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusPill } from '@/components/ui/StatusPill';

export default function ProfileScreen() {
  const version = Constants.expoConfig?.version ?? '0.1.0';
  const bundleId = Constants.expoConfig?.ios?.bundleIdentifier ?? 'com.saveyourupiah.app';

  return (
    <ScreenContainer>
      <View className="gap-6">
        <Text className="text-[28px] font-semibold leading-[34px] tracking-[-0.56px] text-ink-primary">
          Profile
        </Text>

        <Card variant="surface" className="flex-row items-start gap-3.5">
          <InitialAvatar initials="GU" size={52} accessibilityLabel="Guest User avatar" />
          <View className="flex-1 gap-1">
            <Text className="text-[18px] font-medium leading-[24px] tracking-[-0.18px] text-ink-primary">
              Guest Session
            </Text>
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              Quick split bills work without an account. Sign in when Supabase Auth is connected to
              sync goals and payout info.
            </Text>
          </View>
        </Card>

        <View className="gap-2.5">
          <Text className="text-[18px] font-medium leading-[24px] tracking-[-0.18px] text-ink-primary">
            Saved Payout Info
          </Text>
          {/* // TODO: wire Supabase Auth & user payment_info */}
          <Card variant="surface" className="gap-2.5">
            <StatusPill label="Coming soon" tone="darkSky" />
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              No bank account or QRIS saved yet. Payout details will attach automatically to your
              shared bill cards once accounts are enabled.
            </Text>
          </Card>
        </View>

        <View className="gap-2.5">
          <Text className="text-[18px] font-medium leading-[24px] tracking-[-0.18px] text-ink-primary">
            App Info
          </Text>
          <Card variant="secondary" className="gap-2.5">
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                App Name
              </Text>
              <Text className="text-[15px] font-medium leading-[22px] text-ink-primary">
                saveyourupiah
              </Text>
            </View>
            <View className="h-[1px] bg-border-subtle" />
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                Version
              </Text>
              <Text className="tabular-nums text-[15px] font-medium leading-[22px] text-ink-primary">
                v{version}
              </Text>
            </View>
            <View className="h-[1px] bg-border-subtle" />
            <View className="flex-row items-center justify-between">
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                Bundle ID
              </Text>
              <Text className="text-[13px] font-medium leading-[18px] text-ink-primary">
                {bundleId}
              </Text>
            </View>
          </Card>
        </View>
      </View>
    </ScreenContainer>
  );
}
