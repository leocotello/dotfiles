import type { MetadataRoute } from "next";

import { absoluteUrl } from "@/lib/config/env";

/** Personal and tool routes stay out of search engines; everything public may be crawled. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/settings", "/library", "/notifications", "/create", "/api", "/dev"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
