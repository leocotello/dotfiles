import { createHash, timingSafeEqual } from "node:crypto";

import { env } from "@/lib/config/env";
import { runScheduledRefresh } from "@/lib/seed/refresh";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Constant-time check of `Authorization: Bearer <CRON_SECRET>`. */
function isAuthorized(header: string | null, secret: string): boolean {
  const match = header?.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  return timingSafeEqual(digest(match[1].trim()), digest(secret));
}

/**
 * `GET|POST /api/cron/refresh` with `Authorization: Bearer <CRON_SECRET>` (the header schedulers
 * such as Vercel Cron send). Refreshes market data, index values and stats, today's Index of the
 * Day, and prunes expired sessions and rate-limit windows; answers the `ScheduledRefreshReport`
 * of `@/lib/seed` as JSON (status 500 when a step failed). 401 without the right secret; 503 while
 * `CRON_SECRET` is unset, so the endpoint is off by default.
 */
export async function GET(request: Request): Promise<Response> {
  // Reading the header first makes this a request-time handler; it is never prerendered.
  const header = request.headers.get("authorization");
  const secret = env.CRON_SECRET;
  if (!secret) {
    return Response.json(
      { error: "The scheduled refresh is disabled (CRON_SECRET is not set)." },
      { status: 503, headers: NO_STORE },
    );
  }
  if (!isAuthorized(header, secret)) {
    return Response.json(
      { error: "Unauthorized." },
      { status: 401, headers: { ...NO_STORE, "WWW-Authenticate": "Bearer" } },
    );
  }
  const report = await runScheduledRefresh();
  return Response.json(report, { status: report.ok ? 200 : 500, headers: NO_STORE });
}

export const POST = GET;
