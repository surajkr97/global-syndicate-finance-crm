const NEUTRAL = {
  50: '#f7f8fb', 100: '#f0f1f4', 200: '#e7e9ee', 300: '#d9dce3', 400: '#a3a8ba', 500: '#7a8092',
  600: '#656b7b', 700: '#4a5164', 800: '#2e3344', 900: '#1b2030', 950: '#12131c',
};
const INDIGO = {
  50: '#f3f3fe', 100: '#eeeefe', 200: '#d9d9fa', 300: '#bcbcf5', 400: '#9a9aef', 500: '#7a7aeb',
  600: '#5b5bd6', 700: '#4949c4', 800: '#3b3aa6', 900: '#33338a', 950: '#1f1f52',
};
const BRASS = {
  50: '#fbf6ec', 100: '#f5ead2', 200: '#ead3a3', 300: '#ddb76e', 400: '#cf9c45', 500: '#b98330',
  600: '#9c6a22', 700: '#7d531d', 800: '#66441c', 900: '#55391b', 950: '#301e0c',
};

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Page & Surface
        page: 'var(--color-page)',
        surface: {
          DEFAULT: 'var(--color-surface)',
          elevated: 'var(--color-surface-elevated)',
        },
        // Typography
        primary: 'var(--color-text-primary)',
        secondary: 'var(--color-text-secondary)',
        muted: 'var(--color-text-muted)',
        inverse: 'var(--color-text-inverse)',

        // Borders
        border: {
          DEFAULT: 'var(--color-border)',
          subtle: 'var(--color-border-subtle)',
          strong: 'var(--color-border-strong)',
        },
        // Accent
        accent: {
          DEFAULT: 'var(--color-accent)',
          hover: 'var(--color-accent-hover)',
          subtle: 'var(--color-accent-subtle)',
        },
        // Status colors
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        error: 'var(--color-error)',
        info: 'var(--color-info)',

        // Cool greys and one indigo accent
        gray: NEUTRAL, slate: NEUTRAL, zinc: NEUTRAL, neutral: NEUTRAL, stone: NEUTRAL,
        blue: INDIGO, indigo: INDIGO, violet: INDIGO, purple: INDIGO,
        brass: BRASS,
        ink: 'var(--color-ink)',
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Devanagari', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Inter', 'Noto Sans Devanagari', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'monospace'],
      },
      // Three weights only (400, 500, 600): "semibold" reads as medium and "bold" as semibold
      fontWeight: {
        semibold: '500',
        bold: '600',
        extrabold: '600',
        black: '600',
      },
      fontSize: {
        'headline-xl': ['3.5rem', { lineHeight: '1.1', letterSpacing: '-0.03em', fontWeight: '600' }],
        'headline-lg': ['2.5rem', { lineHeight: '1.15', letterSpacing: '-0.02em', fontWeight: '500' }],
        'headline-md': ['1.75rem', { lineHeight: '1.2', letterSpacing: '-0.01em', fontWeight: '500' }],
        'body-lg': ['1.125rem', { lineHeight: '1.75' }],
        'body-md': ['1rem', { lineHeight: '1.7' }],
        'body-sm': ['0.875rem', { lineHeight: '1.6' }],
      },
      spacing: {
        '18': '4.5rem',
        '22': '5.5rem',
      },
      maxWidth: {
        'editorial': '72rem',
        'narrow': '48rem',
      },
      borderRadius: {
        'editorial': '0.625rem',
        'xl': '0.625rem',
        '2xl': '0.75rem',
        '3xl': '0.875rem',
      },
      boxShadow: {
        'subtle': '0 1px 2px rgba(23, 32, 66, 0.05)',
        'card': '0 1px 2px rgba(23, 32, 66, 0.05)',
        'sm': '0 1px 2px rgba(23, 32, 66, 0.06)',
        'DEFAULT': '0 1px 3px rgba(23, 32, 66, 0.08)',
        'md': '0 4px 12px -4px rgba(23, 32, 66, 0.14)',
        'lg': 'var(--shadow-pop)',
        'xl': 'var(--shadow-pop)',
        '2xl': 'var(--shadow-pop)',
        'pop': 'var(--shadow-pop)',
      },
      animation: {
        'fade-in': 'fadeIn 0.4s ease-out forwards',
        'fade-in-up': 'fadeInUp 0.5s ease-out forwards',
        'fade-in-down': 'fadeInDown 0.4s ease-out forwards',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeInDown: {
          '0%': { opacity: '0', transform: 'translateY(-8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
