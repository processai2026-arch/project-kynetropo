import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import tailwindcssAnimate from "tailwindcss-animate";

const tone = (name: string) => ({
  foreground: 'hsl(var(--' + name + '-foreground) / <alpha-value>)',
  surface: 'hsl(var(--' + name + '-surface) / <alpha-value>)',
  border: 'hsl(var(--' + name + '-border) / <alpha-value>)',
});

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "Segoe UI", "Roboto", "sans-serif"],
      },
      colors: {
        ink: {
          DEFAULT: "var(--color-ink)",
          deep: "var(--color-ink-deep)",
        },
        sky: {
          DEFAULT: "var(--color-sky)",
          dark: "var(--color-sky-dark)",
          light: "var(--color-sky-light)",
        },
        flare: "var(--color-flare)",
        surface: {
          DEFAULT: "var(--color-surface)",
          tint: "var(--color-surface-tint)",
        },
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
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
          // The active item's glyph sits one step brighter than its label:
          // collapsed there is no label beside it, and a glyph at label weight
          // disappears into the chip.
          "primary-icon": "hsl(var(--sidebar-primary-icon))",
          muted: "hsl(var(--sidebar-muted))",
        },
        success: tone("success"),
        warning: tone("warning"),
        danger: tone("danger"),
        info: tone("info"),
        neutral: tone("neutral"),
        brand: tone("brand"),
        "accent-violet": tone("accent-violet"),
        "accent-teal": tone("accent-teal"),
        "accent-indigo": tone("accent-indigo"),
        "accent-orange": tone("accent-orange"),
        chart: {
          income: "hsl(var(--chart-income) / <alpha-value>)",
          expense: "hsl(var(--chart-expense) / <alpha-value>)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        // Nav items are squarer than cards on purpose: a rail of pill-shaped
        // rows reads as a list of buttons rather than a menu.
        nav: "0.625rem",
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [
    tailwindcssAnimate,
    plugin(({ addVariant }) => {
      addVariant("phone-skin", "html:not([data-ui=enterprise]) &");
      addVariant("enterprise", "html[data-ui=enterprise] &");
    }),
  ],
} satisfies Config;
