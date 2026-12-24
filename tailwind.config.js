/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        canvas: '#111A14',
        surface: '#203627',
        'surface-secondary': '#18281D',
        'tab-bar': '#0D140F',
        'border-subtle': '#2D4836',
        'accent-lime': '#E8FF40',
        'accent-sky': '#9DC4D5',
        'ink-primary': '#EFEFEF',
        'ink-secondary': '#9FB0A4',
        'ink-on-lime': '#111A14',
        'ink-on-lime-muted': '#203627',
        'ink-on-sky': '#111A14',
        'ink-on-white': '#111A14',
        'status-error': '#F87171',
      },
      borderRadius: {
        hero: '20px',
        card: '14px',
        input: '10px',
        pill: '999px',
      },
      fontFamily: {
        sans: ['Helvetica Neue', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
