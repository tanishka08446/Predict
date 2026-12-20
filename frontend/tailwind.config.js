/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#302a30',
        forest: '#3F6A3B',
        'forest-dark': '#30532d',
        mint: '#c9ebd9',
        accent: 'rgb(var(--color-accent) / <alpha-value>)',
        main: 'rgb(var(--color-main) / <alpha-value>)',
        muted: 'rgb(var(--color-muted) / <alpha-value>)',
        line: 'rgb(var(--color-line) / <alpha-value>)',
        panel: 'rgb(var(--color-panel) / <alpha-value>)',
        subtle: 'rgb(var(--color-subtle) / <alpha-value>)',
        canvas: 'rgb(var(--color-canvas) / <alpha-value>)',
      },
      boxShadow: {
        card: '0 8px 24px rgba(76, 53, 65, .055), 0 2px 5px rgba(76, 53, 65, .025)',
        'card-hover': '0 14px 32px rgba(76, 53, 65, .12), 0 3px 8px rgba(76, 53, 65, .04)',
      },
    },
  },
  plugins: [],
}
