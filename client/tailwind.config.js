/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#172C43',
          secondary: '#263F58',
          muted: '#4A6075',
        },
        sage: {
          DEFAULT: '#527C70',
          hover: '#43685E',
          light: '#E8F0EB',
        },
        surface: {
          DEFAULT: '#FFFFFF',
          secondary: '#F5F6F4',
          border: '#E1E5E2',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        DEFAULT: '6px',
        md: '8px',
        lg: '10px',
      },
    },
  },
  plugins: [],
};
