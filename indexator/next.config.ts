import type { NextConfig } from "next";

/**
 * Baseline response headers for every route. The CSP deliberately has no `script-src`: a
 * nonce-based one would force every page to render per request. What it does lock down needs no
 * nonce: who may frame the app, where forms may post, and `<base>` / plugin injection.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  // Browsers ignore HSTS over plain http, but a local dev origin should never be pinned to https.
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

/**
 * Whole-route prefetches are refused: a static prefetch (`Next-Router-Prefetch: 1`) that names no
 * segment, or the `/_full` segment.
 *
 * Route shells are shared by every visitor of a route (`/i/[slug]` has one shell for all slugs).
 * When the framework rebuilds a shell at run time, it renders it from the request that happens to
 * arrive, and the whole-route payload records that request's path and query as the canonical URL.
 * Served from the shared cache, it would hand one visitor's address (a private index slug, a
 * search query) to anyone asking for any address on the same route. The per-segment payloads the
 * router really prefetches (`/_tree`, `/_index`, one per layout and page) carry no URL, and the
 * router never asks for the whole-route form on a Cache Components app, so refusing it costs
 * nothing. It has to happen here, on the raw request: the proxy never sees these headers.
 *
 * Nothing in the app rebuilds shells at run time either (server actions expire tags, never
 * paths); this is the second lock, for the day someone adds a `revalidatePath`.
 */
const PREFETCH = { type: "header", key: "next-router-prefetch", value: "1" } as const;
const SEGMENT_KEY = "next-router-segment-prefetch";
const wholeRoutePrefetchRefusals = [
  { has: [PREFETCH], missing: [{ type: "header", key: SEGMENT_KEY } as const] },
  { has: [PREFETCH, { type: "header", key: SEGMENT_KEY, value: "/_full" } as const] },
].flatMap((condition) =>
  // "/:path*" does not cover the home page.
  ["/", "/:path*"].map((source) => ({
    source,
    ...condition,
    destination: "/api/prefetch-refused",
  })),
);

const nextConfig: NextConfig = {
  // Lets several dev/build instances run side by side (e.g. e2e tests next to `next dev`).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async rewrites() {
    return { beforeFiles: wholeRoutePrefetchRefusals, afterFiles: [], fallback: [] };
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
