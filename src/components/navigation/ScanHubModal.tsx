import React, { useEffect } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import { QrCode, Receipt, Upload, X } from 'lucide-react-native';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';

export type ScanDestination = '/scan/receipt' | '/scan/friend-qr' | '/scan/transfer-proof';

interface ScanHubModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (route: ScanDestination) => void;
}

interface ScanOption {
  route: ScanDestination;
  title: string;
  description: string;
  icon: React.ReactNode;
}

const SCAN_OPTIONS: ScanOption[] = [
  {
    route: '/scan/receipt',
    title: 'Scan Receipt',
    description: 'Split a hangout bill from a receipt photo',
    icon: <Receipt size={20} color={DARK_FOREST_COLORS.text.onLime} strokeWidth={ICON_STROKE_WIDTH} />,
  },
  {
    route: '/scan/friend-qr',
    title: 'Scan Friend QR',
    description: 'Add a friend to your circle',
    icon: <QrCode size={20} color={DARK_FOREST_COLORS.text.primary} strokeWidth={ICON_STROKE_WIDTH} />,
  },
  {
    route: '/scan/transfer-proof',
    title: 'Scan Transfer Proof',
    description: 'Log a contribution for a Treasurer goal',
    icon: <Upload size={20} color={DARK_FOREST_COLORS.text.primary} strokeWidth={ICON_STROKE_WIDTH} />,
  },
];

export function ScanHubModal({ visible, onClose, onSelect }: ScanHubModalProps) {
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View className="flex-1 justify-end bg-black/75">
        <Pressable
          className="flex-1"
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close scan menu backdrop"
        />
        <View className="w-full max-w-[480px] self-center rounded-t-hero border-t border-border-subtle bg-surface-secondary px-5 pb-8 pt-5">
          <View className="mb-4 flex-row items-center justify-between">
            <View>
              <Text className="text-[18px] font-medium leading-[24px] tracking-[-0.18px] text-ink-primary">
                Scan Hub
              </Text>
              <Text className="text-[13px] font-normal leading-[18px] text-ink-secondary">
                Choose what you want to capture
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close scan menu"
              className="h-[44px] w-[44px] items-center justify-center rounded-pill bg-surface border border-border-subtle"
              style={({ pressed }) => (pressed ? { opacity: 0.8 } : undefined)}
            >
              <X
                size={20}
                color={DARK_FOREST_COLORS.text.primary}
                strokeWidth={ICON_STROKE_WIDTH}
              />
            </Pressable>
          </View>

          <View className="gap-2.5">
            {SCAN_OPTIONS.map((option, index) => {
              const isPrimary = index === 0;
              return (
                <Pressable
                  key={option.route}
                  onPress={() => onSelect(option.route)}
                  accessibilityRole="button"
                  accessibilityLabel={`${option.title}. ${option.description}`}
                  className={`flex-row items-center gap-3.5 rounded-card p-4 ${
                    isPrimary
                      ? 'bg-accent-lime'
                      : 'bg-surface border border-border-subtle'
                  }`}
                  style={({ pressed }) => (pressed ? { opacity: 0.86 } : undefined)}
                >
                  <View
                    className={`h-10 w-10 items-center justify-center rounded-pill ${
                      isPrimary ? 'bg-accent-lime border border-ink-on-lime' : 'bg-canvas'
                    }`}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  >
                    {option.icon}
                  </View>
                  <View className="flex-1">
                    <Text
                      className={`text-[15px] font-semibold leading-[20px] ${
                        isPrimary ? 'text-ink-on-lime' : 'text-ink-primary'
                      }`}
                    >
                      {option.title}
                    </Text>
                    <Text
                      className={`text-[13px] font-normal leading-[18px] ${
                        isPrimary ? 'text-ink-on-lime-muted' : 'text-ink-secondary'
                      }`}
                    >
                      {option.description}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}
