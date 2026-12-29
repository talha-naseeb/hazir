import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { ThemeColors } from '../theme/colors';
import { AppLanguage, rtlRow } from '../theme/typography';
import { ThemePreference } from '../services/themePreference';

interface Props {
  colors: ThemeColors;
  lang: AppLanguage;
  value: ThemePreference;
  onSelect: (preference: ThemePreference) => void;
}

const OPTIONS: {
  key: ThemePreference;
  icon: 'sun' | 'moon' | 'smartphone';
  en: string;
  ar: string;
}[] = [
  { key: 'light', icon: 'sun', en: 'Light', ar: 'فاتح' },
  { key: 'dark', icon: 'moon', en: 'Dark', ar: 'داكن' },
  { key: 'system', icon: 'smartphone', en: 'System', ar: 'النظام' },
];

/** Shared Light / Dark / System segmented selector (drawer + settings). */
export const ThemePreferenceSelector: React.FC<Props> = ({
  colors,
  lang,
  value,
  onSelect,
}) => {
  const isRTL = lang === 'ar';
  return (
    <View
      style={[
        styles.wrap,
        rtlRow(isRTL),
        { backgroundColor: colors.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(5,13,26,0.05)' },
      ]}
    >
      {OPTIONS.map((opt) => {
        const active = value === opt.key;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[
              styles.option,
              active && { backgroundColor: colors.primary },
            ]}
            onPress={() => onSelect(opt.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={isRTL ? opt.ar : opt.en}
          >
            <Feather
              name={opt.icon}
              size={14}
              color={active ? '#FFFFFF' : colors.textSecondary}
            />
            <Text
              style={[
                styles.label,
                { color: active ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              {isRTL ? opt.ar : opt.en}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  option: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
