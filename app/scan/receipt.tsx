import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusPill } from '@/components/ui/StatusPill';
import { useSplitDraftStore, type SplitMode } from '@/store/useSplitDraftStore';

const MODES: { id: SplitMode; label: string; description: string }[] = [
  {
    id: 'proportional',
    label: 'Proportional Tax',
    description: 'Tax, service charge, and discount scale with each person subtotal.',
  },
  {
    id: 'equal',
    label: 'Equal Split',
    description: 'Tax and service charge are divided evenly across all participants.',
  },
];

export default function ScanReceiptScreen() {
  const router = useRouter();
  const splitMode = useSplitDraftStore((state) => state.splitMode);
  const setSplitMode = useSplitDraftStore((state) => state.setSplitMode);

  const activeMode = MODES.find((m) => m.id === splitMode) ?? MODES[0];

  return (
    <ScreenContainer edges={[]} bottomPadding={40}>
      <View className="gap-6">
        <View className="gap-1">
          <Text className="text-[28px] font-semibold leading-[34px] tracking-[-0.56px] text-ink-primary">
            Snap-to-Split
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Choose your tax mode before scanning or entering items
          </Text>
        </View>

        <Card variant="surface" className="gap-3">
          <Text className="text-[15px] font-medium leading-[22px] text-ink-primary">
            Tax & Service Mode
          </Text>
          <View
            className="flex-row rounded-input bg-canvas p-1"
            accessibilityRole="tablist"
            accessibilityLabel="Tax split mode"
          >
            {MODES.map((mode) => {
              const isSelected = splitMode === mode.id;
              return (
                <Pressable
                  key={mode.id}
                  onPress={() => setSplitMode(mode.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isSelected }}
                  className={`min-h-[44px] flex-1 items-center justify-center rounded-[8px] px-3 ${
                    isSelected ? 'bg-accent-lime' : ''
                  }`}
                >
                  <Text
                    className={`text-[13px] font-semibold leading-[18px] ${
                      isSelected ? 'text-ink-on-lime' : 'text-ink-secondary'
                    }`}
                  >
                    {mode.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {activeMode ? (
            <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
              {activeMode.description}
            </Text>
          ) : null}
        </Card>

        {/* // TODO: connect expo-image-picker, expo-image-manipulator, and Gemini Flash Vision Edge Function */}
        <Card variant="secondary" className="gap-3">
          <StatusPill label="Coming soon" tone="sky" />
          <Text className="text-[15px] font-medium leading-[22px] text-ink-primary">
            Receipt camera and OCR extraction
          </Text>
          <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
            Camera capture, image compression, and Gemini Flash Vision JSON parsing connect in the
            next milestone alongside calculateSplitBill.
          </Text>
        </Card>

        <Button
          label="Back to Home"
          variant="white"
          fullWidth
          onPress={() => router.replace('/(tabs)')}
        />
      </View>
    </ScreenContainer>
  );
}
