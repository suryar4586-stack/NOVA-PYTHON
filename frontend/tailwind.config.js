/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ["'Syne Mono'", "monospace"],
        ui:      ["'IBM Plex Sans'", "system-ui", "sans-serif"],
        code:    ["'IBM Plex Mono'", "'Fira Code'", "monospace"],
      },
      colors: {
        // Surface palette — military-grade instrument dark
        s0:  "#080b0f",   // deepest background
        s1:  "#0d1117",   // editor bg
        s2:  "#121920",   // panel bg
        s3:  "#182030",   // raised
        s4:  "#1e2d40",   // border bright
        sb:  "#152030",   // border default
        // Accent palette — surgical precision
        teal:   "#00e5c8",
        amber:  "#f5a623",
        crimson:"#f04040",
        ice:    "#7ecfff",
        ghost:  "#3a5570",
        muted:  "#4a6380",
        faint:  "#243040",
      },
      animation: {
        "pulse-slow": "pulse 3s ease-in-out infinite",
        "fade-in":    "fadeIn .2s ease forwards",
        "slide-up":   "slideUp .25s ease forwards",
      },
      keyframes: {
        fadeIn:  { from: { opacity: 0 },                              to: { opacity: 1 } },
        slideUp: { from: { opacity: 0, transform: "translateY(6px)" }, to: { opacity: 1, transform: "none" } },
      },
    },
  },
  plugins: [],
};
