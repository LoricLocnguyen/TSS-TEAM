/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: '#0b1531',
        panel: '#101d42',
        line: '#26356b',
        teal: '#17b6c9',
      },
    },
  },
  plugins: [],
};
