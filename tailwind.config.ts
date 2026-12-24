import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";
import plugin from "tailwindcss/plugin";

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
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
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
        brand: {
          DEFAULT: "hsl(var(--brand))",
          foreground: "hsl(var(--brand-foreground))",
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
        },
      },
      boxShadow: {
        surface: "0 0 0 1px rgb(20 24 22 / 0.06), 0 16px 40px -16px rgb(20 24 22 / 0.18)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      transitionTimingFunction: {
        soft: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      // Mouvements du parcours : courts, un seul sens de lecture. Sans état
      // final déclaré, l'élément reste à sa place si l'animation ne joue pas.
      keyframes: {
        rise: { from: { opacity: "0", transform: "translateY(8px)" } },
        fade: { from: { opacity: "0" } },
        pop: { from: { opacity: "0", scale: "0.8" } },
        "slide-next": { from: { opacity: "0", transform: "translateX(20px)" } },
        "slide-prev": { from: { opacity: "0", transform: "translateX(-20px)" } },
        shimmer: { to: { backgroundPosition: "-100% 0" } },
        ring: {
          "0%, 100%": { rotate: "0deg" },
          "20%": { rotate: "14deg" },
          "40%": { rotate: "-11deg" },
          "60%": { rotate: "7deg" },
          "80%": { rotate: "-4deg" },
        },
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
        rise: "rise 0.36s cubic-bezier(0.22, 1, 0.36, 1) backwards",
        fade: "fade 0.24s ease-out backwards",
        pop: "pop 0.26s cubic-bezier(0.22, 1, 0.36, 1) backwards",
        "slide-next": "slide-next 0.32s cubic-bezier(0.22, 1, 0.36, 1) backwards",
        "slide-prev": "slide-prev 0.32s cubic-bezier(0.22, 1, 0.36, 1) backwards",
        shimmer: "shimmer 1.6s linear infinite",
        ring: "ring 0.8s ease-in-out 0.45s 2",
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [
    animate,
    // Dispositions du parcours : deux colonnes, puis récapitulatif à gauche
    // (jamais sur un téléphone couché, « low »). Mêmes seuils que hooks/use-layout.ts.
    plugin(({ addVariant }) => {
      addVariant("wide", "@media (min-width: 600px)");
      addVariant("low", "@media (max-height: 480px)");
      addVariant("xwide", "@media (min-width: 840px) and (min-height: 481px)");
    }),
  ],
} satisfies Config;
