/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['IBM Plex Sans', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        ink: {
          950: '#0b0d0c',
          900: '#161819',
          800: '#242728',
          700: '#35393a',
          600: '#4b5051',
          500: '#656b6c',
        },
        accent: {
          50: '#eff7f8',
          100: '#d9edf0',
          200: '#b7dce2',
          300: '#8bc3cd',
          400: '#55a3b2',
          500: '#2d8799',
          600: '#1f6f80',
          700: '#1b5a68',
          800: '#194b56',
          900: '#183f49',
        },
        slate: {
          50: '#f6f7f6',
          100: '#eef0ef',
          200: '#e1e4e2',
          300: '#cfd3d0',
          400: '#6f7471',
          500: '#5d625f',
          600: '#4a4e4c',
          700: '#373a39',
          800: '#242726',
          900: '#141615',
          950: '#0b0d0c',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgb(11 13 12 / 0.05), 0 10px 28px -18px rgb(11 13 12 / 0.22)',
        lifted: '0 3px 6px rgb(11 13 12 / 0.07), 0 16px 34px -18px rgb(11 13 12 / 0.3)',
        pressed: 'inset 0 2px 6px rgb(11 13 12 / 0.16)',
        pop: '0 28px 64px -24px rgb(11 13 12 / 0.36), 0 10px 24px -14px rgb(11 13 12 / 0.22)',
      },
      borderRadius: {
        '4xl': '1.75rem',
      },
    },
  },
  plugins: [],
};
