/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'var(--font-sans)',
          'Plus Jakarta Sans',
          'Tajawal',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
      },
      colors: {
        surface: {
          canvas: 'rgb(var(--surface-canvas) / <alpha-value>)',
          card: 'rgb(var(--surface-card) / <alpha-value>)',
          subtle: 'rgb(var(--surface-subtle) / <alpha-value>)',
        },
        ink: {
          primary: 'rgb(var(--ink-primary) / <alpha-value>)',
          secondary: 'rgb(var(--ink-secondary) / <alpha-value>)',
          muted: 'rgb(var(--ink-muted) / <alpha-value>)',
        },
        line: {
          DEFAULT: 'rgb(var(--border-default) / <alpha-value>)',
        },
        // Arctic Ice & Midnight Navy (keys preserved so existing brand-*/macq-* classes map seamlessly).
        brand: {
          50: '#F0F9FF',
          100: '#E0F2FE',
          400: '#38BDF8',
          500: '#0284C7',
          600: '#0F3460',
          700: '#092242',
          800: '#061830',
          900: '#041122',
          navy: '#07162B',
          navyDark: '#040C18',
          teal: '#38BDF8',
        },
        sand: {
          50: '#FBF8F1',
          100: '#F7F3EA',
          200: '#EFE7D3',
          300: '#E3D5B8',
          400: '#D3BC8A',
        },
        gold: {
          DEFAULT: '#C9A227',
          500: '#C9A227',
          600: '#A9861D',
        },
        macq: {
          navy: '#07162B',
          dark: '#040C18',
          orange: '#0F3460',
          teal: '#38BDF8',
          coral: '#E11D48',
          surfaceLight: '#F0F6FC',
          surfaceDark: '#050D1A',
          cardDark: '#0A192F',
          borderDark: '#1D385E',
        },
      },
      boxShadow: {
        card: '0 1px 2px 0 rgb(7 22 43 / 0.05)',
        elevated: '0 10px 24px -6px rgb(7 22 43 / 0.14), 0 4px 8px -4px rgb(7 22 43 / 0.06)',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
      animation: {
        fadeIn: 'fadeIn 0.18s ease-out both',
      },
    },
  },
  plugins: [],
};
