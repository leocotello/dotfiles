import type { NextRequest } from "next/server";
import { z } from "zod";

import { searchCompanies } from "@/components/builder/server";
import { getViewer, rateLimit } from "@/lib/auth";
import { getClientIp } from "@/lib/auth/cookies";

/** Autocomplete fires as people type; this is far above what typing produces. */
const SEARCH_RATE = { limit: 120, windowSeconds: 60 } as const;

const HEADERS = { "Cache-Control": "private, no-store", Vary: "Cookie" } as const;

const optionalFilter = z
  .string()
  .trim()
  .max(80)
  .optional()
  .transform((value) => (value ? value : null));

const paramsSchema = z.object({
  q: z.string().max(80).optional().default(""),
  sector: optionalFilter,
  country: optionalFilter,
  mic: optionalFilter,
  offset: z.coerce.number().int().min(0).max(5000).optional().default(0),
});

/**
 * `GET /api/securities?q=&sector=&country=&mic=&offset=` — the builder's company autocomplete.
 *
 * Returns `CompanySearchResponse` (`@/components/builder/types`): suggestion groups when there is
 * no text and no filter, otherwise one page of ranked results with market caps. Reference data
 * only, so guests may use it; 400 for invalid parameters, 429 when called too often.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const parsed = paramsSchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) {
    return Response.json({ error: "Invalid search." }, { status: 400, headers: HEADERS });
  }

  const viewer = await getViewer();
  const key = viewer ? `securities:${viewer.id}` : `securities:ip:${await getClientIp()}`;
  const limit = await rateLimit(key, SEARCH_RATE);
  if (!limit.ok) {
    return Response.json(
      { error: "Too many searches. Try again in a moment." },
      { status: 429, headers: { ...HEADERS, "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  return Response.json(await searchCompanies(parsed.data), { headers: HEADERS });
}
