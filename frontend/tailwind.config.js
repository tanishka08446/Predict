/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#18221d',
        forest: '#194a38',
        'forest-dark': '#123b2c',
        mint: '#d9f1e4',
        main: 'rgb(var(--color-main) / <alpha-value>)',
        muted: 'rgb(var(--color-muted) / <alpha-value>)',
        line: 'rgb(var(--color-line) / <alpha-value>)',
        panel: 'rgb(var(--color-panel) / <alpha-value>)',
        subtle: 'rgb(var(--color-subtle) / <alpha-value>)',
        canvas: 'rgb(var(--color-canvas) / <alpha-value>)',
      },
      boxShadow: {
        card: '0 12px 32px rgba(25, 54, 39, .06)',
        'card-hover': '0 18px 42px rgba(25, 54, 39, .12)',
      },
    },
  },
  plugins: [],
}
