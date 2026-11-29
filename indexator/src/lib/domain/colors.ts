/**
 * Accent colours a creator can give an index (and the avatar colours of profiles). These are
 * token names only; the design system maps each token to actual light/dark theme values.
 */
export const INDEX_COLORS = [
  "cobalt",
  "violet",
  "plum",
  "rose",
  "orange",
  "amber",
  "lime",
  "emerald",
  "teal",
  "sky",
  "slate",
  "sand",
] as const;

export type IndexColor = (typeof INDEX_COLORS)[number];

export const DEFAULT_INDEX_COLOR: IndexColor = "cobalt";

/** Human-readable names for colour pickers (also the accessible label of each swatch). */
export const INDEX_COLOR_LABELS: Record<IndexColor, string> = {
  cobalt: "Cobalt",
  violet: "Violet",
  plum: "Plum",
  rose: "Rose",
  orange: "Orange",
  amber: "Amber",
  lime: "Lime",
  emerald: "Emerald",
  teal: "Teal",
  sky: "Sky",
  slate: "Slate",
  sand: "Sand",
};

export function isIndexColor(value: unknown): value is IndexColor {
  return typeof value === "string" && (INDEX_COLORS as readonly string[]).includes(value);
}

/**
 * A stable colour for something that has no chosen colour yet (e.g. a new profile's avatar):
 * the same seed always maps to the same token.
 */
export function colorFromSeed(seed: string): IndexColor {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return INDEX_COLORS[hash % INDEX_COLORS.length];
}
