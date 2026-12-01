import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/lib/config/env";
import { isCategorySlug } from "@/lib/domain/categories";
import { isMic, parseSymbol } from "@/lib/domain/exchanges";

/**
 * Real 404 statuses for addresses that can be ruled out without the database or the session.
 *
 * Pages under Cache Components send their static shell first, so a `notFound()` in the page
 * streams the 404 screen with status 200 (plus noindex). Anything decided here happens before
 * that. Only public, constant facts are checked: an index, profile or collection slug is never
 * judged here, so a private resource stays indistinguishable from a missing one.
 *
 * Prefetch requests cannot be judged here: the framework removes the router's request headers
 * before the proxy sees a request. Whole-route prefetches are refused in `next.config.ts`.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const [, section, segment] = pathname.split("/");

  const missing =
    (section === "dev" && !devToolsEnabled()) ||
    (section === "explore" && segment !== "all" && !isCategorySlug(decode(segment))) ||
    (section === "stocks" && !isKnownMarketSymbol(decode(segment)));

  if (!missing) return NextResponse.next();
  return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
}

function devToolsEnabled(): boolean {
  return env.NODE_ENV !== "production" || env.ENABLE_DEV_TOOLS === true;
}

function decode(segment: string | undefined): string {
  try {
    return decodeURIComponent(segment ?? "");
  } catch {
    return "";
  }
}

/** `TICKER.MIC` on an exchange Indexator lists (whether the ticker exists is the page's call). */
function isKnownMarketSymbol(symbol: string): boolean {
  const parsed = parseSymbol(symbol.toUpperCase());
  return parsed !== null && isMic(parsed.mic);
}

export const config = {
  matcher: ["/dev/:path*", "/explore/:category", "/stocks/:symbol"],
};
