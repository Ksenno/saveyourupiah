import React, { useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import { Stack } from 'expo-router';
import { Banknote, Globe, Palette } from 'lucide-react-native';
import { CurrencyPopover } from '@/components/settings/CurrencyPopover';
import { SettingsRow } from '@/components/settings/SettingsRow';
import { FadeInEntrance } from '@/components/ui/MotionPrimitives';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { DARK_FOREST_COLORS, ICON_STROKE_WIDTH } from '@/theme/tokens';
import { triggerSelectionHaptic } from '@/utils/haptics';
import {
  APPEARANCE_OPTIONS,
  CURRENCY_OPTIONS,
  LANGUAGE_OPTIONS,
  getAppearanceLabel,
  getCurrencyShortValue,
  getLanguageLabel,
  getSettingsStrings,
} from '@/utils/preferences';

const LANGUAGE_MENU_OPTIONS = LANGUAGE_OPTIONS.map((option) => ({
  value: option.code,
  label: option.label,
}));

const CURRENCY_MENU_OPTIONS = CURRENCY_OPTIONS.map((option) => ({
  value: option.code,
  label: option.code,
}));

const APPEARANCE_MENU_OPTIONS = APPEARANCE_OPTIONS.map((option) => ({
  value: option.code,
  label: option.label,
}));

export default function PreferencesScreen() {
  const language = usePreferencesStore((s) => s.language);
  const currency = usePreferencesStore((s) => s.currency);
  const appearance = usePreferencesStore((s) => s.appearance);
  const setLanguage = usePreferencesStore((s) => s.setLanguage);
  const setCurrency = usePreferencesStore((s) => s.setCurrency);
  const setAppearance = usePreferencesStore((s) => s.setAppearance);

  const [languageOpen, setLanguageOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  const [languageLayout, setLanguageLayout] = useState({ y: 0, height: 60 });
  const [currencyLayout, setCurrencyLayout] = useState({ y: 61, height: 60 });
  const [appearanceLayout, setAppearanceLayout] = useState({ y: 122, height: 60 });

  const strings = getSettingsStrings(language);

  const handleToggleLanguage = () => {
    triggerSelectionHaptic();
    setCurrencyOpen(false);
    setAppearanceOpen(false);
    setLanguageOpen((prev) => !prev);
  };

  const handleToggleCurrency = () => {
    triggerSelectionHaptic();
    setLanguageOpen(false);
    setAppearanceOpen(false);
    setCurrencyOpen((prev) => !prev);
  };

  const handleToggleAppearance = () => {
    triggerSelectionHaptic();
    setLanguageOpen(false);
    setCurrencyOpen(false);
    setAppearanceOpen((prev) => !prev);
  };

  const handleLanguageRowLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setLanguageLayout({ y: Math.round(y), height: Math.round(height) });
  };

  const handleCurrencyRowLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setCurrencyLayout({ y: Math.round(y), height: Math.round(height) });
  };

  const handleAppearanceRowLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setAppearanceLayout({ y: Math.round(y), height: Math.round(height) });
  };

  return (
    <ScreenContainer edges={[]} bottomPadding={48}>
      <Stack.Screen options={{ title: strings.preferencesSection }} />
      <FadeInEntrance delay={0}>
        <View className="relative pb-48">
          <View className="overflow-hidden rounded-card border border-border-subtle bg-surface">
            <View onLayout={handleLanguageRowLayout}>
              <SettingsRow
                icon={
                  <Globe
                    size={18}
                    color={DARK_FOREST_COLORS.accent.sky}
                    strokeWidth={ICON_STROKE_WIDTH}
                  />
                }
                label={strings.languageLabel}
                value={getLanguageLabel(language)}
                chevron="down"
                accessibilityExpanded={languageOpen}
                onPress={handleToggleLanguage}
              />
            </View>

            <View className="h-[1px] bg-border-subtle" />

            <View onLayout={handleCurrencyRowLayout}>
              <SettingsRow
                icon={
                  <Banknote
                    size={18}
                    color={DARK_FOREST_COLORS.accent.sky}
                    strokeWidth={ICON_STROKE_WIDTH}
                  />
                }
                label={strings.currencyLabel}
                value={getCurrencyShortValue(currency)}
                chevron="down"
                accessibilityExpanded={currencyOpen}
                onPress={handleToggleCurrency}
              />
            </View>

            <View className="h-[1px] bg-border-subtle" />

            <View onLayout={handleAppearanceRowLayout}>
              <SettingsRow
                icon={
                  <Palette
                    size={18}
                    color={DARK_FOREST_COLORS.accent.sky}
                    strokeWidth={ICON_STROKE_WIDTH}
                  />
                }
                label={strings.appearanceLabel}
                value={getAppearanceLabel(appearance)}
                badge={strings.comingSoonBadge}
                chevron="down"
                accessibilityExpanded={appearanceOpen}
                onPress={handleToggleAppearance}
              />
            </View>
          </View>

          <CurrencyPopover
            visible={languageOpen}
            top={languageLayout.y}
            rowHeight={languageLayout.height}
            width={204}
            closeAccessibilityLabel="Close language menu"
            options={LANGUAGE_MENU_OPTIONS}
            selectedValue={language}
            onSelect={setLanguage}
            onClose={() => setLanguageOpen(false)}
          />

          <CurrencyPopover
            visible={currencyOpen}
            top={currencyLayout.y}
            rowHeight={currencyLayout.height}
            closeAccessibilityLabel="Close currency menu"
            options={CURRENCY_MENU_OPTIONS}
            selectedValue={currency}
            onSelect={setCurrency}
            onClose={() => setCurrencyOpen(false)}
          />

          <CurrencyPopover
            visible={appearanceOpen}
            top={appearanceLayout.y}
            rowHeight={appearanceLayout.height}
            width={196}
            closeAccessibilityLabel="Close appearance menu"
            options={APPEARANCE_MENU_OPTIONS}
            selectedValue={appearance}
            onSelect={setAppearance}
            onClose={() => setAppearanceOpen(false)}
          />
        </View>
      </FadeInEntrance>
    </ScreenContainer>
  );
}
