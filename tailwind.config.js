/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: '#000', 
        secondary: '#F59E0B',
        tertiary: '#10B981',
      },
    },
    fontFamily: {
      fontFamily: ['Poppins', 'sans-serif'],
    },
  },
  plugins: [],
}
