import type { NextRequest } from "next/server";

import { getViewer, rateLimit } from "@/lib/auth";
import { getClientIp } from "@/lib/auth/cookies";
import { parseSearchParams, searchAll } from "@/lib/search";

/** Autocomplete fires on every keystroke; this is far above what typing produces. */
const SEARCH_RATE = { limit: 120, windowSeconds: 60 } as const;

/** Results depend on who is asking (private indices), so nothing may be stored by caches. */
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", Vary: "Cookie" } as const;

/**
 * `GET /api/search?q=<text>&scope=all|companies|indices|creators|categories&limit=1..20`
 *
 * Returns `SearchResults` (see `@/lib/search/types`) as JSON for the signed-in viewer (or a guest).
 * An empty `q` returns suggestions. 400 for invalid parameters, 429 when called too often.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const params = parseSearchParams(request.nextUrl.searchParams);
  if (!params.ok) {
    return Response.json({ error: params.error }, { status: 400, headers: PRIVATE_HEADERS });
  }

  const viewer = await getViewer();
  const key = viewer ? `search:${viewer.id}` : `search:ip:${await getClientIp()}`;
  const limit = await rateLimit(key, SEARCH_RATE);
  if (!limit.ok) {
    return Response.json(
      { error: "Too many searches. Try again in a moment." },
      {
        status: 429,
        headers: { ...PRIVATE_HEADERS, "Retry-After": String(limit.retryAfterSeconds) },
      },
    );
  }

  const { q, scope, limit: perGroup } = params.value;
  const results = await searchAll(q, viewer, { scope, limit: perGroup });
  return Response.json(results, { headers: PRIVATE_HEADERS });
}
