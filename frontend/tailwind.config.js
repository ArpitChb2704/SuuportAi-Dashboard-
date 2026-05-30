/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#f0f4ff',
          100: '#dde6ff',
          200: '#c0cfff',
          300: '#92acff',
          400: '#607dff',
          500: '#3b55f5',
          600: '#2a3eea',
          700: '#222fd6',
          800: '#1e28ad',
          900: '#1e2888',
        },
      },
    },
  },
  plugins: [],
}
