import type { CSSProperties } from "react";

export type ThemeColors = {
  /** Buttons, links, highlights. */
  primary: string;
  /** Text drawn on top of `primary`. */
  primaryForeground: string;
  background: string;
  foreground: string;
  /** Cards, subtle panels. */
  surface: string;
  /** Secondary text, borders. */
  muted: string;
};

export type ThemeSection =
  | { type: "hero"; heading?: string; subheading?: string; ctaLabel?: string }
  | { type: "featured"; heading?: string }
  | { type: "all-products"; heading?: string }
  | { type: "about"; heading?: string };

export const FONT_OPTIONS = {
  sans: "var(--font-sans-store), ui-sans-serif, system-ui, sans-serif",
  serif: "var(--font-serif-store), ui-serif, Georgia, serif",
  rounded: "var(--font-rounded-store), ui-rounded, system-ui, sans-serif",
} as const;
export type ThemeFont = keyof typeof FONT_OPTIONS;

export const DEFAULT_COLORS: ThemeColors = {
  primary: "#0f766e",
  primaryForeground: "#ffffff",
  background: "#ffffff",
  foreground: "#111827",
  surface: "#f4f4f5",
  muted: "#6b7280",
};

export const DEFAULT_SECTIONS: ThemeSection[] = [
  { type: "hero" },
  { type: "featured", heading: "Featured" },
  { type: "all-products", heading: "All products" },
  { type: "about", heading: "About us" },
];

/** Background palettes a merchant picks from; they then choose any brand colour on top. */
export const PALETTES = {
  fresh: { label: "Fresh", background: "#ffffff", foreground: "#111827", surface: "#f3f4f6", muted: "#6b7280" },
  warm: { label: "Warm", background: "#fffbf5", foreground: "#292524", surface: "#fdf0dc", muted: "#78716c" },
  blush: { label: "Blush", background: "#fff7fa", foreground: "#3b0a24", surface: "#fbe4ef", muted: "#86506b" },
  night: { label: "Night", background: "#0b0f19", foreground: "#f3f4f6", surface: "#161b2b", muted: "#9ca3af" },
} as const;
export type PaletteName = keyof typeof PALETTES;
export const PALETTE_NAMES = Object.keys(PALETTES) as PaletteName[];

export const FONT_LABELS: Record<ThemeFont, string> = {
  sans: "Modern",
  serif: "Elegant",
  rounded: "Friendly",
};
export const FONT_NAMES = Object.keys(FONT_OPTIONS) as ThemeFont[];

/** Black or white — whichever reads better on top of `hex`. */
export function readableOn(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.4 ? "#111111" : "#ffffff";
}

export function buildThemeColors(palette: PaletteName, primary: string): ThemeColors {
  const { background, foreground, surface, muted } = PALETTES[palette] ?? PALETTES.fresh;
  return { background, foreground, surface, muted, primary, primaryForeground: readableOn(primary) };
}

/** Turns a shop's theme into CSS variables consumed by Tailwind (`bg-brand`, `text-store-muted`…). */
export function themeStyle(colors: Partial<ThemeColors> | null | undefined, font: string): CSSProperties {
  const c = { ...DEFAULT_COLORS, ...colors };
  return {
    "--store-primary": c.primary,
    "--store-primary-fg": c.primaryForeground,
    "--store-bg": c.background,
    "--store-fg": c.foreground,
    "--store-surface": c.surface,
    "--store-muted": c.muted,
    "--store-font": FONT_OPTIONS[font as ThemeFont] ?? FONT_OPTIONS.sans,
  } as CSSProperties;
}
