/**
 * The 11 sectors every company is classified into. Stored by name in `companies.sector`; the order
 * here is the display order of sector breakdowns and filters.
 */
export const SECTORS = [
  "Technology",
  "Communication & Media",
  "Consumer Discretionary",
  "Consumer Staples",
  "Healthcare",
  "Financials",
  "Industrials",
  "Energy",
  "Materials",
  "Utilities",
  "Real Estate",
] as const;

export type Sector = (typeof SECTORS)[number];

export function isSector(value: unknown): value is Sector {
  return typeof value === "string" && (SECTORS as readonly string[]).includes(value);
}

/** Stable kebab-case key of a sector for URLs, query params and CSS hooks (`communication-media`). */
export function sectorKey(sector: Sector): string {
  return sector
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Reverse of `sectorKey`; `undefined` for an unknown key. */
export function sectorFromKey(key: string): Sector | undefined {
  return SECTORS.find((sector) => sectorKey(sector) === key);
}

/** Sector and industry assigned to ETF securities (benchmark proxies). */
export const ETF_SECTOR: Sector = "Financials";
export const ETF_INDUSTRY = "Exchange-Traded Fund";
