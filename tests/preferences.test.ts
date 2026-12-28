import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  getAppearanceLabel,
  getCurrencyShortValue,
  getLanguageLabel,
  getSettingsStrings,
  parseStoredPreferences,
  validatePasswordChange,
} from '@/utils/preferences';

describe('preferences helpers', () => {
  it('returns defaults for empty or invalid stored JSON', () => {
    expect(parseStoredPreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parseStoredPreferences(undefined)).toEqual(DEFAULT_PREFERENCES);
    expect(parseStoredPreferences('{bad json')).toEqual(DEFAULT_PREFERENCES);
  });

  it('keeps valid values and falls back for unknown enum entries', () => {
    expect(
      parseStoredPreferences(JSON.stringify({ language: 'id', currency: 'USD', appearance: 'light' })),
    ).toEqual({
      language: 'id',
      currency: 'USD',
      appearance: 'light',
    });

    expect(
      parseStoredPreferences(
        JSON.stringify({ language: 'fr', currency: 'EUR', appearance: 'neon' }),
      ),
    ).toEqual(DEFAULT_PREFERENCES);
  });

  it('formats active preference labels cleanly', () => {
    expect(getLanguageLabel('en')).toBe('English');
    expect(getLanguageLabel('id')).toBe('Bahasa Indonesia');
    expect(getCurrencyShortValue('IDR')).toBe('IDR');
    expect(getCurrencyShortValue('SGD')).toBe('SGD');
    expect(getAppearanceLabel('dark')).toBe('Dark Forest');
    expect(getAppearanceLabel('light')).toBe('Light Editorial');
    expect(getAppearanceLabel('system')).toBe('System');
  });

  it('validates password changes in English and Indonesian', () => {
    expect(validatePasswordChange('12345', '12345', 'en')).toBe(
      'New password must be at least 6 characters.',
    );
    expect(validatePasswordChange('123456', '654321', 'en')).toBe('Passwords do not match.');
    expect(validatePasswordChange('12345', '12345', 'id')).toBe(
      'Kata sandi baru minimal 6 karakter.',
    );
    expect(validatePasswordChange('secret1', 'secret1', 'en')).toBeNull();
  });

  it('provides complete localized string dictionaries', () => {
    expect(getSettingsStrings('en').settingsTitle).toBe('Settings & Preferences');
    expect(getSettingsStrings('id').settingsTitle).toBe('Pengaturan & Preferensi');
  });
});
