/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#F7F8FA',
        surface: '#F1F3F5',
        line: 'rgba(0, 0, 0, 0.06)',
        sub: '#71717A',
        ink: '#18181B',
        bad: '#DC2626',
      },
      boxShadow: {
        xs: '0 1px 2px rgba(0, 0, 0, 0.06), 0 0 0 1px rgba(0, 0, 0, 0.03)',
        sm: '0 1px 3px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.02)',
      },
      fontFamily: {
        sans: ['"Inter"', '"Pretendard Variable"', '"Pretendard"', '-apple-system', 'BlinkMacSystemFont', '"Apple SD Gothic Neo"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
