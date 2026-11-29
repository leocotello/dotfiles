/**
 * Icons a creator can pick as the cover of an index. Names are lucide-react icon names in
 * kebab-case; `icon-registry.ts` maps each one to its component.
 */
export const INDEX_ICONS = [
  "sparkles",
  "cpu",
  "bot",
  "rocket",
  "satellite",
  "shield",
  "zap",
  "sun",
  "wind",
  "leaf",
  "flame",
  "fuel",
  "factory",
  "hammer",
  "heart-pulse",
  "dna",
  "pill",
  "microscope",
  "landmark",
  "banknote",
  "shopping-bag",
  "gem",
  "globe",
  "map",
  "crown",
  "users",
  "graduation-cap",
  "lightbulb",
  "trending-up",
  "building-2",
  "plane",
  "ship",
  "train-front",
  "wheat",
  "droplets",
  "lock",
  "gamepad-2",
  "music",
  "film",
  "coffee",
  "car",
  "battery-charging",
  "atom",
  "brain",
  "anchor",
  "mountain",
  "trophy",
  "star",
] as const;

export type IndexIconName = (typeof INDEX_ICONS)[number];

export const DEFAULT_INDEX_ICON: IndexIconName = "sparkles";

export function isIndexIcon(value: unknown): value is IndexIconName {
  return typeof value === "string" && (INDEX_ICONS as readonly string[]).includes(value);
}
