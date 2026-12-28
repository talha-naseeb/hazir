/**
 * Official Hazir brand identity — Concept 2 (Arabic ribbon ح pin).
 * One mark everywhere: mobile in-app logo, app icon, adaptive icon,
 * splash, web-admin (web-admin/public/hazir-mark.png), website
 * (hazir.online/brand/*) and email header.
 */
import { SHIFTLY_PALETTE } from '../theme/colors';

export interface HazirLogoSpec {
  conceptId: 'CONCEPT_2_ARABIC_RIBBON_PIN';
  /** Transparent ribbon mark used inside the navy badge. */
  markAsset: 'assets/hazir-mark.png';
  /** Full-bleed mark-on-navy app icon. */
  iconAsset: 'assets/icon.png';
  /** Android adaptive-icon foreground (transparent, safe-zone padded). */
  adaptiveIconAsset: 'assets/adaptive-icon.png';
  /** Splash lockup (mark + Hazir wordmark on navy). */
  splashAsset: 'assets/splash.png';
  colors: {
    badgeBackground: string;
    badgeBorder: string;
    accent: string;
  };
}

export function getHazirLogoSpec(isDark: boolean = false): HazirLogoSpec {
  return {
    conceptId: 'CONCEPT_2_ARABIC_RIBBON_PIN',
    markAsset: 'assets/hazir-mark.png',
    iconAsset: 'assets/icon.png',
    adaptiveIconAsset: 'assets/adaptive-icon.png',
    splashAsset: 'assets/splash.png',
    colors: {
      badgeBackground: SHIFTLY_PALETTE.brandNavy,
      badgeBorder: isDark
        ? 'rgba(125, 211, 252, 0.25)'
        : 'rgba(125, 211, 252, 0.22)',
      accent: SHIFTLY_PALETTE.brandTeal,
    },
  };
}
