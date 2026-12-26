import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

export type HapticImpactStyle = 'light' | 'medium' | 'heavy';
export type HapticNotificationType = 'success' | 'warning' | 'error';

const IMPACT_STYLE_MAP: Record<HapticImpactStyle, Haptics.ImpactFeedbackStyle> = {
  light: Haptics.ImpactFeedbackStyle.Light,
  medium: Haptics.ImpactFeedbackStyle.Medium,
  heavy: Haptics.ImpactFeedbackStyle.Heavy,
};

const NOTIFICATION_TYPE_MAP: Record<HapticNotificationType, Haptics.NotificationFeedbackType> = {
  success: Haptics.NotificationFeedbackType.Success,
  warning: Haptics.NotificationFeedbackType.Warning,
  error: Haptics.NotificationFeedbackType.Error,
};

function runSafeHaptic(task: () => Promise<void>): void {
  if (Platform.OS === 'web') {
    return;
  }
  try {
    void task().catch(() => {});
  } catch {
    // Ignore unsupported devices or simulator environments
  }
}

export function triggerSelectionHaptic(): void {
  runSafeHaptic(() => Haptics.selectionAsync());
}

export function triggerImpactHaptic(style: HapticImpactStyle = 'light'): void {
  runSafeHaptic(() => Haptics.impactAsync(IMPACT_STYLE_MAP[style]));
}

export function triggerNotificationHaptic(type: HapticNotificationType): void {
  runSafeHaptic(() => Haptics.notificationAsync(NOTIFICATION_TYPE_MAP[type]));
}
