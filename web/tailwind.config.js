/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['Inter', '"Segoe UI"', 'system-ui', 'sans-serif'],
      },
      colors: {
        canvas: 'var(--bg-canvas)',
        panel: 'var(--bg-panel)',
        card: 'var(--bg-card)',
        elevated: 'var(--bg-elevated)',
        surface: 'var(--bg-surface)',
        border: 'var(--border)',
        primary: 'var(--text-primary)',
        secondary: 'var(--text-secondary)',
        accent: 'var(--accent)',
        'accent-hover': 'var(--accent-hover)',
        lossless: 'var(--lossless)',
        enhanced: 'var(--enhanced)',
        highq: 'var(--highq)',
        lowq: 'var(--lowq)',
      },
    },
  },
  plugins: [],
};
