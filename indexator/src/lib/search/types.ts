/**
 * DTOs of universal search. Type-only, importable from client components (the autocomplete).
 */

import type { IndexColor } from "../domain/colors";
import type { IndexIconName } from "../domain/icons";
import type { IndexStatus, IndexVisibility } from "../domain/methodology";
import type { IndexCreator } from "../indices/types";

export const SEARCH_SCOPES = ["all", "companies", "indices", "creators", "categories"] as const;
export type SearchScope = (typeof SEARCH_SCOPES)[number];

export interface SearchCompany {
  securityId: string;
  /** `TICKER.MIC`, the `/stocks/<symbol>` segment. */
  symbol: string;
  ticker: string;
  name: string;
  exchange: { mic: string; code: string };
  country: string;
  sector: string;
  type: "common" | "etf";
  /** The alias that matched, when the match was on an alias ("Google" → Alphabet). */
  matchedAlias: string | null;
  /** Public indices holding it (popularity). */
  indexCount: number;
}

export interface SearchIndex {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  category: string;
  icon: IndexIconName;
  color: IndexColor;
  creator: Pick<IndexCreator, "id" | "username" | "displayName">;
  followersCount: number;
  /** The viewer's own private indices and drafts appear in their own results only. */
  visibility: IndexVisibility;
  status: IndexStatus;
}

export interface SearchCreator extends IndexCreator {
  isPrivate: boolean;
  /** `null` for a private profile. */
  followersCount: number | null;
}

export interface SearchCategory {
  slug: string;
  name: string;
  description: string;
  icon: IndexIconName;
  /** Public indices in the category. */
  indexCount: number;
}

/**
 * Grouped results. For an empty query `isSuggestions` is `true` and the groups hold suggestions:
 * trending indices, popular categories and popular companies (`creators` is empty).
 */
export interface SearchResults {
  query: string;
  isSuggestions: boolean;
  companies: SearchCompany[];
  indices: SearchIndex[];
  creators: SearchCreator[];
  categories: SearchCategory[];
}
