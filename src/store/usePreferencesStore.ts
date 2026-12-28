import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';
import {
  DEFAULT_PREFERENCES,
  parseStoredPreferences,
  type AppAppearance,
  type AppCurrency,
  type AppLanguage,
  type StoredPreferences,
} from '@/utils/preferences';

const STORAGE_KEY = 'saveyourupiah.preferences.v1';

const isWebSsr = () => Platform.OS === 'web' && typeof window === 'undefined';

async function readPersisted(): Promise<StoredPreferences> {
  if (isWebSsr()) {
    return { ...DEFAULT_PREFERENCES };
  }
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return parseStoredPreferences(raw);
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

async function writePersisted(next: StoredPreferences): Promise<void> {
  if (isWebSsr()) {
    return;
  }
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal: keep updated value in memory even if device storage fails.
  }
}

interface PreferencesState extends StoredPreferences {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setLanguage: (language: AppLanguage) => void;
  setCurrency: (currency: AppCurrency) => void;
  setAppearance: (appearance: AppAppearance) => void;
}

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  ...DEFAULT_PREFERENCES,
  hydrated: false,
  hydrate: async () => {
    if (get().hydrated) {
      return;
    }
    const stored = await readPersisted();
    set({ ...stored, hydrated: true });
  },
  setLanguage: (language) => {
    const { currency, appearance } = get();
    set({ language });
    void writePersisted({ language, currency, appearance });
  },
  setCurrency: (currency) => {
    const { language, appearance } = get();
    set({ currency });
    void writePersisted({ language, currency, appearance });
  },
  setAppearance: (appearance) => {
    const { language, currency } = get();
    set({ appearance });
    void writePersisted({ language, currency, appearance });
  },
}));
