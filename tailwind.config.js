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
        // 포인트 색 (페리윙클). brand=표시용, DEFAULT=글자 있는 버튼(흰 글자 대비 4.6:1)
        accent: {
          DEFAULT: '#5468E8',
          hover: '#4659DB',
          press: '#3B4BC4',
          brand: '#7E8FFF',
          soft: '#EEF0FF',
          ink: '#3B4BC4',
        },
      },
      boxShadow: {
        xs: '0 1px 2px rgba(0, 0, 0, 0.06), 0 0 0 1px rgba(0, 0, 0, 0.03)',
        sm: '0 1px 3px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.02)',
      },
      // 기본보다 한 단계씩 크게 (아이패드·폰 가독성)
      fontSize: {
        xs: ['13px', { lineHeight: '18px' }],
        sm: ['15px', { lineHeight: '22px' }],
        base: ['17px', { lineHeight: '26px' }],
        lg: ['19px', { lineHeight: '28px' }],
        xl: ['22px', { lineHeight: '30px' }],
        '2xl': ['26px', { lineHeight: '34px' }],
        '3xl': ['32px', { lineHeight: '40px' }],
        '4xl': ['40px', { lineHeight: '48px' }],
      },
      fontFamily: {
        sans: ['"Inter Variable"', '-apple-system', 'BlinkMacSystemFont', '"Apple SD Gothic Neo"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
