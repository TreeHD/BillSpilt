import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{vue,ts,js}'],
  theme: {
    extend: {
      colors: {
        line: { DEFAULT: '#06C755', dark: '#04A647' },
        ink: { DEFAULT: '#111827', muted: '#6B7280', faint: '#9CA3AF' },
      },
      fontFamily: {
        sans: [
          '"PingFang TC"',
          '"Noto Sans TC"',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
} satisfies Config;
