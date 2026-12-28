import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { getHazirLogoSpec } from '../services/logoSpec';
import { SHIFTLY_PALETTE, ThemeColors } from '../theme/colors';
import { TYPOGRAPHY } from '../theme/typography';

export interface ShiftlyLogoProps {
  colors: ThemeColors;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  layout?: 'row' | 'stacked';
  showWordmark?: boolean;
  showSubtitle?: boolean;
  forceLightWordmark?: boolean;
}

export const ShiftlyLogo: React.FC<ShiftlyLogoProps> = ({
  colors,
  size = 'md',
  layout = 'row',
  showWordmark = true,
  showSubtitle = false,
  forceLightWordmark = false,
}) => {
  const spec = getHazirLogoSpec(colors.isDark);

  const badgeSize =
    size === 'sm' ? 32 : size === 'lg' ? 54 : size === 'xl' ? 76 : 40;
  const markSize =
    size === 'sm' ? 20 : size === 'lg' ? 36 : size === 'xl' ? 50 : 26;
  const borderRadius =
    size === 'sm' ? 9 : size === 'lg' ? 14 : size === 'xl' ? 20 : 11;
  const fontSize =
    size === 'sm' ? 20 : size === 'lg' ? 30 : size === 'xl' ? 36 : 24;

  const wordmarkColor =
    forceLightWordmark || colors.isDark
      ? SHIFTLY_PALETTE.white
      : SHIFTLY_PALETTE.inkPrimaryLight;

  const subtitleColor =
    forceLightWordmark || colors.isDark
      ? SHIFTLY_PALETTE.inkMutedDark
      : SHIFTLY_PALETTE.inkMutedLight;

  const isStacked = layout === 'stacked';

  return (
    <View style={[styles.container, isStacked && styles.containerStacked]}>
      {/* Hazir Concept 2 Arabic ribbon ح pin mark — identical to Web Admin */}
      <View
        style={[
          styles.iconBadge,
          {
            width: badgeSize,
            height: badgeSize,
            borderRadius,
            backgroundColor: spec.colors.badgeBackground,
            borderColor: spec.colors.badgeBorder,
          },
        ]}
      >
        <Image
          source={require('../../assets/hazir-mark.png')}
          style={{ width: markSize, height: markSize }}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      </View>

      {showWordmark && (
        <View
          style={[
            styles.wordmarkColumn,
            isStacked && styles.wordmarkColumnStacked,
          ]}
        >
          <View style={styles.wordmarkRow}>
            <Text
              style={[
                TYPOGRAPHY.brandBold,
                {
                  color: wordmarkColor,
                  fontSize,
                  letterSpacing: -0.5,
                },
              ]}
            >
              Hazir
            </Text>
          </View>
          {showSubtitle && (
            <Text
              style={[
                styles.subtitleText,
                isStacked && styles.subtitleTextStacked,
                {
                  color: subtitleColor,
                },
              ]}
            >
              SMART ATTENDANCE
            </Text>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  containerStacked: {
    flexDirection: 'column',
    alignItems: 'center',
    gap: 10,
  },
  iconBadge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 4,
  },
  wordmarkColumn: {
    justifyContent: 'center',
  },
  wordmarkColumnStacked: {
    alignItems: 'center',
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  subtitleText: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  subtitleTextStacked: {
    textAlign: 'center',
  },
});
