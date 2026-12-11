/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { line: '#e5e5e5', surface: '#f5f5f5', sub: '#737373', ink: '#0a0a0a', bad: '#dc2626' },
      fontFamily: { sans: ['-apple-system', 'BlinkMacSystemFont', '"Apple SD Gothic Neo"', '"Pretendard"', '"Noto Sans KR"', 'system-ui', 'sans-serif'] },
    },
  },
  plugins: [],
}
