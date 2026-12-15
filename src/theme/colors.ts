/**
 * Official Shiftly Design System — Single Source of Truth
 * Mirrors web-admin/src/index.css and web-admin/tailwind.config.js so mobile
 * and web admin share identical Arctic Ice & Midnight Navy light/dark tokens.
 */
export const SHIFTLY_PALETTE = {
  // Arctic Ice & Midnight Navy scale (matches web-admin tailwind brand.*)
  brand50: '#F0F9FF',
  brand100: '#E0F2FE',
  brand400: '#38BDF8',
  brand500: '#0284C7',
  brand600: '#0F3460',
  brand700: '#092242',
  brand800: '#061830',
  brandNavy: '#07162B',
  brandNavyDark: '#040C18',
  brandTeal: '#38BDF8',
  brandCoral: '#E11D48',

  // Light Surfaces & Inks (matches web-admin :root RGB tokens)
  surfaceCanvasLight: '#F0F6FC', // rgb(240 246 252)
  surfaceCardLight: '#FFFFFF',   // rgb(255 255 255)
  surfaceSubtleLight: '#E2EEF9', // rgb(226 238 249)
  borderLight: '#C9DCF0',        // rgb(201 220 240)
  inkPrimaryLight: '#0A1628',    // rgb(10 22 40)
  inkSecondaryLight: '#334E68',  // rgb(51 78 104)
  inkMutedLight: '#556F8C',      // rgb(85 111 140)

  // Dark Surfaces & Inks (matches web-admin .dark RGB tokens)
  surfaceCanvasDark: '#050D1A',  // rgb(5 13 26)
  surfaceCardDark: '#0A192F',    // rgb(10 25 47)
  surfaceSubtleDark: '#102442',  // rgb(16 36 66)
  borderDark: '#1D385E',         // rgb(29 56 94)
  inkPrimaryDark: '#F0F7FF',     // rgb(240 247 255)
  inkSecondaryDark: '#BDD4EE',   // rgb(189 212 238)
  inkMutedDark: '#86A7CC',       // rgb(134 167 204)

  // Pure Neutrals
  white: '#FFFFFF',
  black: '#000000',
} as const;

/**
 * Legacy compatibility alias mapped to the unified Shiftly Web-Admin palette
 * (mirrors web-admin tailwind.config.js `macq.*` aliases).
 */
export const MACQUIRES_PALETTE = {
  oxfordBlue: SHIFTLY_PALETTE.brandNavy,        // #0B1F24
  prussianBlue: SHIFTLY_PALETTE.brand600,       // #0F766E
  indigoDye: SHIFTLY_PALETTE.brand700,          // #115E59
  bdazzledBlue: '#1E293B',                      // Slate 800
  davysGrey: SHIFTLY_PALETTE.inkSecondaryLight, // #475569
  spanishGrey: SHIFTLY_PALETTE.inkMutedLight,   // #64748B
  orangePantone: SHIFTLY_PALETTE.brand500,      // #0D9488
  white: SHIFTLY_PALETTE.white,
  black: SHIFTLY_PALETTE.black,
} as const;

export interface ThemeColors {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  primary: string;
  primaryBright: string;
  primarySoft: string;
  secondary: string;
  secondarySoft: string;
  tertiary: string;
  tertiarySoft: string;
  accent: string;
  accentSoft: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnPrimary: string;
  border: string;
  successBg: string;
  successText: string;
  warningBg: string;
  warningText: string;
  dangerBg: string;
  dangerText: string;
  rejectButton: string;
  badgeRed: string;
  shadow: string;
}

export const lightColors: ThemeColors = {
  isDark: false,
  background: SHIFTLY_PALETTE.surfaceCanvasLight,     // #F0F6FC
  surface: SHIFTLY_PALETTE.surfaceCardLight,          // #FFFFFF
  surfaceElevated: SHIFTLY_PALETTE.surfaceCardLight,  // #FFFFFF
  surfaceSubtle: SHIFTLY_PALETTE.surfaceSubtleLight,  // #E2EEF9
  primary: SHIFTLY_PALETTE.brand600,                  // #0F3460 (brand-600)
  primaryBright: SHIFTLY_PALETTE.brand500,            // #0284C7 (brand-500)
  primarySoft: SHIFTLY_PALETTE.brand50,               // #F0F9FF (brand-50)
  secondary: SHIFTLY_PALETTE.brandNavy,               // #07162B (brand-navy)
  secondarySoft: SHIFTLY_PALETTE.brand100,            // #E0F2FE (brand-100)
  tertiary: SHIFTLY_PALETTE.brand700,                 // #092242 (brand-700)
  tertiarySoft: SHIFTLY_PALETTE.brand50,              // #F0F9FF
  accent: SHIFTLY_PALETTE.brand500,                   // #0284C7 (brand-500)
  accentSoft: SHIFTLY_PALETTE.brand100,               // #E0F2FE (brand-100)
  textPrimary: SHIFTLY_PALETTE.inkPrimaryLight,       // #0A1628
  textSecondary: SHIFTLY_PALETTE.inkSecondaryLight,   // #334E68
  textMuted: SHIFTLY_PALETTE.inkMutedLight,           // #556F8C
  textOnPrimary: SHIFTLY_PALETTE.white,               // #FFFFFF
  border: SHIFTLY_PALETTE.borderLight,                // #C9DCF0
  successBg: '#ECFDF5',                               // emerald-50
  successText: '#047857',                             // emerald-700
  warningBg: '#FFFBEB',                               // amber-50
  warningText: '#B45309',                             // amber-700
  dangerBg: '#FFF1F2',                                // rose-50
  dangerText: '#BE123C',                              // rose-700
  rejectButton: SHIFTLY_PALETTE.inkSecondaryLight,    // #334E68
  badgeRed: SHIFTLY_PALETTE.brandCoral,               // #E11D48
  shadow: SHIFTLY_PALETTE.inkPrimaryLight,            // #0A1628
};

export const darkColors: ThemeColors = {
  isDark: true,
  background: SHIFTLY_PALETTE.surfaceCanvasDark,      // #050D1A
  surface: SHIFTLY_PALETTE.surfaceCardDark,           // #0A192F
  surfaceElevated: SHIFTLY_PALETTE.surfaceSubtleDark, // #102442
  surfaceSubtle: SHIFTLY_PALETTE.surfaceSubtleDark,   // #102442
  primary: SHIFTLY_PALETTE.brand500,                  // #0284C7 (brand-500)
  primaryBright: SHIFTLY_PALETTE.brand400,            // #38BDF8 (brand-400)
  primarySoft: '#102442',                             // Midnight subtle over cardDark
  secondary: SHIFTLY_PALETTE.brandTeal,               // #38BDF8 (brand-teal)
  secondarySoft: '#0D2547',                           // Deep navy tint over cardDark
  tertiary: SHIFTLY_PALETTE.brand400,                 // #38BDF8
  tertiarySoft: '#102442',
  accent: SHIFTLY_PALETTE.brand400,                   // #38BDF8 (focus ring / dark accent)
  accentSoft: '#102442',
  textPrimary: SHIFTLY_PALETTE.inkPrimaryDark,        // #F0F7FF
  textSecondary: SHIFTLY_PALETTE.inkSecondaryDark,    // #BDD4EE
  textMuted: SHIFTLY_PALETTE.inkMutedDark,            // #86A7CC
  textOnPrimary: SHIFTLY_PALETTE.white,               // #FFFFFF
  border: SHIFTLY_PALETTE.borderDark,                 // #1D385E
  successBg: '#062B22',
  successText: '#34D399',                             // emerald-400
  warningBg: '#2B1F09',
  warningText: '#FBBF24',                             // amber-400
  dangerBg: '#2D0F18',
  dangerText: '#FB7185',                              // rose-400
  rejectButton: '#334155',                            // slate-700
  badgeRed: SHIFTLY_PALETTE.brandCoral,               // #E11D48
  shadow: SHIFTLY_PALETTE.black,                      // #000000
};
