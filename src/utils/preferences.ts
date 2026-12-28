export type AppLanguage = 'en' | 'id';
export type AppCurrency = 'IDR' | 'USD' | 'SGD' | 'MYR';
export type AppAppearance = 'dark' | 'light' | 'system';

export interface StoredPreferences {
  language: AppLanguage;
  currency: AppCurrency;
  appearance: AppAppearance;
}

export interface LanguageOption {
  code: AppLanguage;
  label: string;
  shortLabel: string;
}

export interface CurrencyOption {
  code: AppCurrency;
  label: string;
  symbol: string;
  shortValue: string;
}

export interface AppearanceOption {
  code: AppAppearance;
  label: string;
}

export const DEFAULT_PREFERENCES: StoredPreferences = {
  language: 'en',
  currency: 'IDR',
  appearance: 'dark',
};

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { code: 'en', label: 'English', shortLabel: 'English' },
  { code: 'id', label: 'Bahasa Indonesia', shortLabel: 'Indonesia' },
] as const;

export const CURRENCY_OPTIONS: readonly CurrencyOption[] = [
  { code: 'IDR', label: 'Indonesian Rupiah', symbol: 'Rp', shortValue: 'IDR' },
  { code: 'USD', label: 'US Dollar', symbol: '$', shortValue: 'USD' },
  { code: 'SGD', label: 'Singapore Dollar', symbol: 'S$', shortValue: 'SGD' },
  { code: 'MYR', label: 'Malaysian Ringgit', symbol: 'RM', shortValue: 'MYR' },
] as const;

export const APPEARANCE_OPTIONS: readonly AppearanceOption[] = [
  { code: 'dark', label: 'Dark Forest' },
  { code: 'light', label: 'Light Editorial' },
  { code: 'system', label: 'System' },
] as const;

const VALID_LANGUAGES = new Set<string>(LANGUAGE_OPTIONS.map((o) => o.code));
const VALID_CURRENCIES = new Set<string>(CURRENCY_OPTIONS.map((o) => o.code));
const VALID_APPEARANCES = new Set<string>(APPEARANCE_OPTIONS.map((o) => o.code));

export function parseStoredPreferences(raw: string | null | undefined): StoredPreferences {
  if (!raw) {
    return { ...DEFAULT_PREFERENCES };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof StoredPreferences, unknown>>;
    return {
      language:
        typeof parsed.language === 'string' && VALID_LANGUAGES.has(parsed.language)
          ? (parsed.language as AppLanguage)
          : DEFAULT_PREFERENCES.language,
      currency:
        typeof parsed.currency === 'string' && VALID_CURRENCIES.has(parsed.currency)
          ? (parsed.currency as AppCurrency)
          : DEFAULT_PREFERENCES.currency,
      appearance:
        typeof parsed.appearance === 'string' && VALID_APPEARANCES.has(parsed.appearance)
          ? (parsed.appearance as AppAppearance)
          : DEFAULT_PREFERENCES.appearance,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function getLanguageLabel(code: AppLanguage): string {
  return LANGUAGE_OPTIONS.find((item) => item.code === code)?.label ?? 'English';
}

export function getCurrencyShortValue(code: AppCurrency): string {
  return CURRENCY_OPTIONS.find((item) => item.code === code)?.shortValue ?? 'IDR';
}

export function getAppearanceLabel(code: AppAppearance): string {
  return APPEARANCE_OPTIONS.find((item) => item.code === code)?.label ?? 'Dark Forest';
}

export function validatePasswordChange(
  newPassword: string,
  confirmPassword: string,
  language: AppLanguage = 'en',
): string | null {
  const isId = language === 'id';
  if (newPassword.length < 6) {
    return isId
      ? 'Kata sandi baru minimal 6 karakter.'
      : 'New password must be at least 6 characters.';
  }
  if (newPassword !== confirmPassword) {
    return isId
      ? 'Konfirmasi kata sandi tidak cocok.'
      : 'Passwords do not match.';
  }
  return null;
}

export interface SettingsStrings {
  profileTitle: string;
  openSettingsLabel: string;
  editProfile: string;
  savedPayoutInfo: string;
  settingsTitle: string;
  preferencesSection: string;
  preferencesListSubtitle: string;
  accountSecuritySection: string;
  accountSecurityListSubtitle: string;
  aboutSection: string;
  aboutListSubtitle: string;
  languageLabel: string;
  languageHint: string;
  currencyLabel: string;
  currencyHint: string;
  appearanceLabel: string;
  appearanceHint: string;
  comingSoonBadge: string;
  accountLabel: string;
  accountSubtitle: string;
  securityLabel: string;
  securitySubtitle: string;
  securityHint: string;
  appInfoTitle: string;
  appNameLabel: string;
  versionLabel: string;
  bundleIdLabel: string;
  signOutLabel: string;
  signingOutLabel: string;
  signOutConfirmHint: string;
  confirmSignOutLabel: string;
  cancelLabel: string;
  accountScreenTitle: string;
  linkedEmailTitle: string;
  emailVerified: string;
  emailUnverified: string;
  providerLabel: string;
  changePasswordTitle: string;
  changePasswordHint: string;
  newPasswordLabel: string;
  newPasswordPlaceholder: string;
  confirmPasswordLabel: string;
  confirmPasswordPlaceholder: string;
  updatePasswordCta: string;
  updatingPasswordCta: string;
  passwordUpdatedSuccess: string;
  deleteAccountTitle: string;
  deleteAccountSubtitle: string;
  deleteAccountImpact: string;
  deleteConfirmPrompt: string;
  deleteConfirmPlaceholder: string;
  deleteAccountCta: string;
  deletePendingNotice: string;
  signInRequiredTitle: string;
  signInRequiredDesc: string;
  signInOnProfileCta: string;
}

const EN_STRINGS: SettingsStrings = {
  profileTitle: 'Profile',
  openSettingsLabel: 'Open Settings & Preferences',
  editProfile: 'Edit Profile',
  savedPayoutInfo: 'Saved Payout Info',
  settingsTitle: 'Settings & Preferences',
  preferencesSection: 'Preferences',
  preferencesListSubtitle: 'Language, currency, appearance',
  accountSecuritySection: 'Account & Security',
  accountSecurityListSubtitle: 'Email, password, app lock',
  aboutSection: 'About',
  aboutListSubtitle: 'App info, version, bundle ID',
  languageLabel: 'Language',
  languageHint: '',
  currencyLabel: 'Currency',
  currencyHint: 'Display only.',
  appearanceLabel: 'Appearance',
  appearanceHint: 'Light Editorial & System coming soon.',
  comingSoonBadge: 'Soon',
  accountLabel: 'Account',
  accountSubtitle: 'Email, password, delete',
  securityLabel: 'Security',
  securitySubtitle: 'PIN / Biometrics',
  securityHint: 'App lock coming soon.',
  appInfoTitle: 'App Info',
  appNameLabel: 'App Name',
  versionLabel: 'Version',
  bundleIdLabel: 'Bundle ID',
  signOutLabel: 'Sign Out',
  signingOutLabel: 'Signing out...',
  signOutConfirmHint: 'You will need to sign in again to sync goals and friends.',
  confirmSignOutLabel: 'Confirm Sign Out',
  cancelLabel: 'Cancel',
  accountScreenTitle: 'Account',
  linkedEmailTitle: 'Linked Email',
  emailVerified: 'Verified',
  emailUnverified: 'Pending',
  providerLabel: 'Sign-In Method',
  changePasswordTitle: 'Change Password',
  changePasswordHint: 'Choose a new password with at least 6 characters.',
  newPasswordLabel: 'New Password',
  newPasswordPlaceholder: 'Enter new password',
  confirmPasswordLabel: 'Confirm New Password',
  confirmPasswordPlaceholder: 'Re-enter new password',
  updatePasswordCta: 'Update Password',
  updatingPasswordCta: 'Updating...',
  passwordUpdatedSuccess: 'Password updated.',
  deleteAccountTitle: 'Delete Account',
  deleteAccountSubtitle: 'Permanently remove your profile and saved payout info',
  deleteAccountImpact:
    'Deleting your account removes your profile, friendships, payout details, and active goal memberships.',
  deleteConfirmPrompt: 'Type DELETE below to confirm',
  deleteConfirmPlaceholder: 'DELETE',
  deleteAccountCta: 'Delete Account',
  deletePendingNotice:
    'Self-service deletion is not enabled on this server yet. Connect the backend delete_my_account RPC to complete removal.',
  signInRequiredTitle: 'Sign in required',
  signInRequiredDesc: 'Sign in on the Profile tab to manage your linked email and password.',
  signInOnProfileCta: 'Go to Profile',
};

const ID_STRINGS: SettingsStrings = {
  profileTitle: 'Profil',
  openSettingsLabel: 'Buka Pengaturan & Preferensi',
  editProfile: 'Edit Profil',
  savedPayoutInfo: 'Info Rekening Tersimpan',
  settingsTitle: 'Pengaturan & Preferensi',
  preferencesSection: 'Preferensi',
  preferencesListSubtitle: 'Bahasa, mata uang, tampilan',
  accountSecuritySection: 'Akun & Keamanan',
  accountSecurityListSubtitle: 'Email, kata sandi, kunci aplikasi',
  aboutSection: 'Tentang',
  aboutListSubtitle: 'Info aplikasi, versi, bundle ID',
  languageLabel: 'Bahasa',
  languageHint: '',
  currencyLabel: 'Mata Uang',
  currencyHint: 'Tampilan saja.',
  appearanceLabel: 'Tampilan',
  appearanceHint: 'Light Editorial & Sistem segera hadir.',
  comingSoonBadge: 'Segera',
  accountLabel: 'Akun',
  accountSubtitle: 'Email, kata sandi, hapus',
  securityLabel: 'Keamanan',
  securitySubtitle: 'PIN / Biometrik',
  securityHint: 'Kunci aplikasi segera hadir.',
  appInfoTitle: 'Info Aplikasi',
  appNameLabel: 'Nama Aplikasi',
  versionLabel: 'Versi',
  bundleIdLabel: 'Bundle ID',
  signOutLabel: 'Keluar',
  signingOutLabel: 'Keluar...',
  signOutConfirmHint: 'Kamu perlu masuk kembali untuk menyinkronkan target dan teman.',
  confirmSignOutLabel: 'Konfirmasi Keluar',
  cancelLabel: 'Batal',
  accountScreenTitle: 'Akun',
  linkedEmailTitle: 'Email Tertaut',
  emailVerified: 'Terverifikasi',
  emailUnverified: 'Menunggu',
  providerLabel: 'Metode Masuk',
  changePasswordTitle: 'Ubah Kata Sandi',
  changePasswordHint: 'Pilih kata sandi baru minimal 6 karakter.',
  newPasswordLabel: 'Kata Sandi Baru',
  newPasswordPlaceholder: 'Masukkan kata sandi baru',
  confirmPasswordLabel: 'Konfirmasi Kata Sandi Baru',
  confirmPasswordPlaceholder: 'Ulangi kata sandi baru',
  updatePasswordCta: 'Perbarui Kata Sandi',
  updatingPasswordCta: 'Memperbarui...',
  passwordUpdatedSuccess: 'Kata sandi berhasil diperbarui.',
  deleteAccountTitle: 'Hapus Akun',
  deleteAccountSubtitle: 'Hapus permanen profil dan info rekening tersimpan',
  deleteAccountImpact:
    'Menghapus akun akan menghapus profil, pertemanan, info rekening, dan keanggotaan target aktif.',
  deleteConfirmPrompt: 'Ketik DELETE di bawah untuk konfirmasi',
  deleteConfirmPlaceholder: 'DELETE',
  deleteAccountCta: 'Hapus Akun',
  deletePendingNotice:
    'Penghapusan akun mandiri belum aktif di server ini. Sambungkan RPC delete_my_account di backend untuk menyelesaikan proses.',
  signInRequiredTitle: 'Perlu masuk',
  signInRequiredDesc: 'Masuk di tab Profil untuk mengelola email tertaut dan kata sandi.',
  signInOnProfileCta: 'Ke Profil',
};

export function getSettingsStrings(language: AppLanguage): SettingsStrings {
  return language === 'id' ? ID_STRINGS : EN_STRINGS;
}
