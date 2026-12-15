import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          deep: '#120B59',
          indigo: '#1F06AC',
          primary: '#0F42C0',
          sky: '#5882E8',
          soft: '#EEF3FD',
          lime: '#E3EF4F',
        },
      },
      fontFamily: {
        sans: ['"Public Sans"', 'system-ui', 'sans-serif'],
        heading: ['"Plus Jakarta Sans"', '"Public Sans"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
