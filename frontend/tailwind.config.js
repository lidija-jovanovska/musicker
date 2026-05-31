/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "sans-serif"],
      },
      colors: {
        spotify: {
          black: "#121212",
          dark: "#181818",
          gray: "#282828",
          "light-gray": "#3e3e3e",
          muted: "#b3b3b3",
          green: "#1DB954",
          "green-hover": "#1ed760",
        },
      },
    },
  },
  plugins: [],
};
