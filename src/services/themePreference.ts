import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/** User theme choice inside the app. 'system' follows the device setting. */
export type ThemePreference = 'light' | 'dark' | 'system';

export const THEME_PREFERENCE_KEY = 'hazir.theme.preference';

export async function loadThemePreference(): Promise<ThemePreference> {
  try {
    const stored =
      Platform.OS === 'web'
        ? globalThis.localStorage?.getItem(THEME_PREFERENCE_KEY)
        : await SecureStore.getItemAsync(THEME_PREFERENCE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // Preference is cosmetic; never block app start on storage.
  }
  return 'system';
}

export async function saveThemePreference(
  preference: ThemePreference,
): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(THEME_PREFERENCE_KEY, preference);
    } else {
      await SecureStore.setItemAsync(THEME_PREFERENCE_KEY, preference);
    }
  } catch {
    // Cosmetic only.
  }
}
