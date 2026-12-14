/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
      },
      colors: {
        saris: {
          cream: '#FAF6EF',
          sand: '#F1E8D9',
          ink: '#1F1B18',
          muted: '#6E645C',
          terracotta: '#C84B31',
          terracottaDark: '#A63A23',
          indigo: '#243B6B',
          gold: '#D99B26',
          sage: '#2D6A4F',
        },
      },
    },
  },
  plugins: [],
};
