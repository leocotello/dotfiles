import type { IndexIconName } from "./icons";

export interface Category {
  /** URL segment (`/explore/<slug>`) and the value stored in `indices.category`. */
  slug: string;
  name: string;
  /** One line for category pages and pickers. */
  description: string;
  icon: IndexIconName;
}

/** The index categories, in display order. */
export const CATEGORIES = [
  {
    slug: "technology",
    name: "Technology",
    description: "Software, semiconductors, hardware and the platforms the digital economy runs on.",
    icon: "cpu",
  },
  {
    slug: "artificial-intelligence",
    name: "Artificial Intelligence",
    description: "Companies building AI models, chips and infrastructure, or being reshaped by them.",
    icon: "sparkles",
  },
  {
    slug: "energy",
    name: "Energy",
    description: "Oil and gas, utilities, renewables and everything that powers the grid.",
    icon: "zap",
  },
  {
    slug: "healthcare",
    name: "Healthcare",
    description: "Pharma, biotech, medical devices and the businesses that deliver care.",
    icon: "heart-pulse",
  },
  {
    slug: "finance",
    name: "Finance",
    description: "Banks, insurers, exchanges, asset managers and payment networks.",
    icon: "landmark",
  },
  {
    slug: "consumer-goods",
    name: "Consumer Goods",
    description: "Brands, retailers and everyday products people buy, wear and eat.",
    icon: "shopping-bag",
  },
  {
    slug: "industrial",
    name: "Industrial",
    description: "Manufacturing, machinery, transport, materials and heavy industry.",
    icon: "factory",
  },
  {
    slug: "defense",
    name: "Defense",
    description: "Defense contractors, aerospace manufacturers and security technology.",
    icon: "shield",
  },
  {
    slug: "emerging-markets",
    name: "Emerging Markets",
    description: "Companies listed or operating in fast-growing developing economies.",
    icon: "trending-up",
  },
  {
    slug: "sustainability",
    name: "Sustainability",
    description: "Clean energy, the circular economy and businesses built around the transition.",
    icon: "leaf",
  },
  {
    slug: "leadership-founders",
    name: "Leadership & Founders",
    description: "Baskets defined by who founded or runs the company, backed by cited sources.",
    icon: "crown",
  },
  {
    slug: "geography",
    name: "Geography",
    description: "Ideas organised around a country, a region or a single stock market.",
    icon: "map",
  },
  {
    slug: "alternative-themes",
    name: "Alternative Themes",
    description: "Everything that does not fit a box: space, gaming, luxury, oddball theses.",
    icon: "lightbulb",
  },
] as const satisfies readonly Category[];

export type CategorySlug = (typeof CATEGORIES)[number]["slug"];

export const CATEGORY_SLUGS = CATEGORIES.map((category) => category.slug) as [
  CategorySlug,
  ...CategorySlug[],
];

/** Used when an index has no (or an unknown) category. */
export const DEFAULT_CATEGORY_SLUG: CategorySlug = "alternative-themes";

export function isCategorySlug(value: unknown): value is CategorySlug {
  return typeof value === "string" && (CATEGORY_SLUGS as readonly string[]).includes(value);
}

/** The category for a slug, or `undefined` when the slug is not one of ours. */
export function getCategory(slug: string | null | undefined): Category | undefined {
  return CATEGORIES.find((category) => category.slug === slug);
}

/** Display name for a stored category slug; falls back to the slug itself for unknown values. */
export function categoryName(slug: string): string {
  return getCategory(slug)?.name ?? slug;
}
