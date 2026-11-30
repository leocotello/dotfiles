/**
 * Hex equivalents of the design tokens in globals.css, for the few places CSS variables cannot
 * reach: the web manifest, `theme-color`, generated icons and Open Graph images (`next/og`).
 * Components never import this — they use the Tailwind token utilities (bg-paper, text-ink…).
 */
import type { IndexColor } from "@/lib/domain/colors";

export interface IndexColorHex {
  /** Fill colour. */
  solid: string;
  /** Text on `solid`. */
  on: string;
  /** Tinted background. */
  subtle: string;
  /** Text on `subtle` or on paper. */
  ink: string;
}

export interface BrandPalette {
  paper: string;
  surface: string;
  sunken: string;
  ink: string;
  inkSecondary: string;
  inkTertiary: string;
  line: string;
  lineStrong: string;
  accent: string;
  accentSubtle: string;
  accentInk: string;
  gain: string;
  loss: string;
  warning: string;
  index: Record<IndexColor, IndexColorHex>;
  /** Categorical chart colours in their fixed order. */
  chart: readonly string[];
}

export const BRAND_LIGHT: BrandPalette = {
  paper: "#fbfaf7",
  surface: "#ffffff",
  sunken: "#f4f2ee",
  ink: "#14171d",
  inkSecondary: "#4a4d54",
  inkTertiary: "#6a6d74",
  line: "#e5e3de",
  lineStrong: "#cac7c2",
  accent: "#1742b3",
  accentSubtle: "#e9f0fe",
  accentInk: "#1742b3",
  gain: "#027743",
  loss: "#be222a",
  warning: "#895603",
  index: {
    cobalt: {
      solid: "#1742b3",
      on: "#ffffff",
      subtle: "#e9f0ff",
      ink: "#21459d",
    },
    violet: {
      solid: "#7150c9",
      on: "#ffffff",
      subtle: "#f0eeff",
      ink: "#523696",
    },
    plum: {
      solid: "#9b439a",
      on: "#ffffff",
      subtle: "#fee8fc",
      ink: "#762575",
    },
    rose: {
      solid: "#bb2c58",
      on: "#ffffff",
      subtle: "#ffeaed",
      ink: "#8b173d",
    },
    orange: {
      solid: "#ba5002",
      on: "#ffffff",
      subtle: "#feece3",
      ink: "#7e3400",
    },
    amber: {
      solid: "#b98207",
      on: "#14171d",
      subtle: "#fbeedb",
      ink: "#6e4b01",
    },
    lime: {
      solid: "#6e9c14",
      on: "#14171d",
      subtle: "#e9f5dc",
      ink: "#405d02",
    },
    emerald: {
      solid: "#04804f",
      on: "#ffffff",
      subtle: "#e2f6e9",
      ink: "#035c38",
    },
    teal: {
      solid: "#007c79",
      on: "#ffffff",
      subtle: "#e1f5f4",
      ink: "#045957",
    },
    sky: {
      solid: "#0574a6",
      on: "#ffffff",
      subtle: "#e3f3fe",
      ink: "#035379",
    },
    slate: {
      solid: "#616d7d",
      on: "#ffffff",
      subtle: "#ecf0f6",
      ink: "#434e5e",
    },
    sand: {
      solid: "#9e8b6b",
      on: "#14171d",
      subtle: "#f5efe5",
      ink: "#5e503b",
    },
  },
  chart: ["#2858cd", "#dc701c", "#079390", "#d29f0a", "#8a2b8a", "#318c4c", "#3596cc", "#c72c53"],
};

export const BRAND_DARK: BrandPalette = {
  paper: "#111316",
  surface: "#191b1f",
  sunken: "#0b0c10",
  ink: "#eeede9",
  inkSecondary: "#aeb1b6",
  inkTertiary: "#8b8e94",
  line: "#282a2f",
  lineStrong: "#3f4249",
  accent: "#2d5ed4",
  accentSubtle: "#172647",
  accentInk: "#93b7ff",
  gain: "#52cd86",
  loss: "#f97770",
  warning: "#ebb854",
  index: {
    cobalt: {
      solid: "#76a2ff",
      on: "#111316",
      subtle: "#1b2844",
      ink: "#a7c4fe",
    },
    violet: {
      solid: "#a793f5",
      on: "#111316",
      subtle: "#2a2341",
      ink: "#c5b9ff",
    },
    plum: {
      solid: "#cf87cc",
      on: "#111316",
      subtle: "#362035",
      ink: "#e8ade5",
    },
    rose: {
      solid: "#ed7c94",
      on: "#111316",
      subtle: "#3f1d24",
      ink: "#ffa8b7",
    },
    orange: {
      solid: "#e48b5d",
      on: "#111316",
      subtle: "#3c2113",
      ink: "#fab08c",
    },
    amber: {
      solid: "#e3b56d",
      on: "#111316",
      subtle: "#342610",
      ink: "#e2be86",
    },
    lime: {
      solid: "#a6cd73",
      on: "#111316",
      subtle: "#222d12",
      ink: "#b1d18b",
    },
    emerald: {
      solid: "#6db78d",
      on: "#111316",
      subtle: "#182f22",
      ink: "#9ad4b1",
    },
    teal: {
      solid: "#6ab4b0",
      on: "#111316",
      subtle: "#172d2c",
      ink: "#98d1ce",
    },
    sky: {
      solid: "#63aedd",
      on: "#111316",
      subtle: "#152c3a",
      ink: "#92ccf3",
    },
    slate: {
      solid: "#99a6b8",
      on: "#111316",
      subtle: "#242930",
      ink: "#b8c5d8",
    },
    sand: {
      solid: "#cfbb9a",
      on: "#111316",
      subtle: "#2f281b",
      ink: "#d5c1a0",
    },
  },
  chart: ["#5686f2", "#e47e38", "#16a7a3", "#c29528", "#b158b0", "#3b9555", "#4ea2d4", "#db546d"],
};

/** The app tile (favicon, app icon): the same in both themes. */
export const BRAND_TILE = {
  background: "#1742b3",
  ink: "#ffffff",
  accent: "#93b7ff",
} as const;

export const BRAND_NAME = "Indexator";
export const BRAND_TAGLINE = "Your ideas. Your indices.";
