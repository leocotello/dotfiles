/**
 * URL parameters of search (`/search?q=&scope=` and `GET /api/search`), validated the same way
 * on the server and in the client.
 */

import { z } from "zod";

import { SEARCH_SCOPES } from "./types";

/** Longer queries are refused outright; up to this length they are trimmed to 100 characters. */
export const SEARCH_PARAM_MAX = 500;

export const searchParamsSchema = z.object({
  q: z.string().max(SEARCH_PARAM_MAX, "The search query is too long.").default(""),
  scope: z.enum(SEARCH_SCOPES).default("all"),
  limit: z.coerce.number().int().min(1).max(20).optional(),
});

export type SearchParams = z.output<typeof searchParamsSchema>;

/**
 * Parses URL search params (a `URLSearchParams` or a page's `searchParams` object). Returns the
 * zod error message when they are invalid.
 */
export function parseSearchParams(
  params: URLSearchParams | Record<string, string | string[] | undefined>,
): { ok: true; value: SearchParams } | { ok: false; error: string } {
  const get = (key: string): string | undefined => {
    if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
    const value = params[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const parsed = searchParamsSchema.safeParse({
    q: get("q"),
    scope: get("scope") || undefined,
    limit: get("limit") || undefined,
  });
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid search." };
}
