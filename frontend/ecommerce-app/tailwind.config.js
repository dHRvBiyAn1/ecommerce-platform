/** @type {import('tailwindcss').Config} */
import animate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./src/**/*.{html,ts}"],
  theme: {
    container: {
      center: true,
      padding: "1.5rem",
      screens: {
        "2xl": "1440px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      // Lime text is unreadable on white, so accent text is ink in the light theme.
      textColor: { accent: { DEFAULT: "hsl(var(--accent-text))", foreground: "hsl(var(--accent-foreground))" } },
      fontFamily: {
        display: ["Geist", "system-ui", "sans-serif"],
        sans: ["Geist", "system-ui", "sans-serif"],
        mono: ['"Geist Mono"', "ui-monospace", "monospace"],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        rise: { from: { opacity: "0", transform: "translateY(10px)" } },
        grow: { from: { transform: "scaleY(0)" } },
        stretch: { from: { transform: "scaleX(0)" } },
        draw: { from: { strokeDashoffset: "1" } },
        pop: { "40%": { transform: "scale(1.25)" } },
      },
      animation: {
        "fade-in": "fade-in 0.4s cubic-bezier(0.22, 1, 0.36, 1) both",
        rise: "rise 0.3s cubic-bezier(0.22, 1, 0.36, 1) backwards",
        grow: "grow 0.4s cubic-bezier(0.22, 1, 0.36, 1) 0.15s backwards",
        stretch: "stretch 0.4s cubic-bezier(0.22, 1, 0.36, 1) 0.15s backwards",
        draw: "draw 0.6s ease-out 0.15s backwards",
        pop: "pop 0.25s ease-out",
      },
    },
  },
  plugins: [
    animate,
    // Too low for an admin table under its number cards. Below 1280px these take two lines.
    ({ addVariant }) =>
      addVariant("low", [
        "@media (min-width: 768px) and (max-height: 639px)",
        "@media (min-width: 768px) and (max-width: 1279px) and (min-height: 640px) and (max-height: 767px)",
      ]),
  ],
};
