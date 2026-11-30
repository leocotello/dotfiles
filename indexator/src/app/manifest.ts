import type { MetadataRoute } from "next";

import { BRAND_LIGHT, BRAND_NAME, BRAND_TAGLINE } from "@/components/brand/brand-colors";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_NAME,
    short_name: BRAND_NAME,
    description: `${BRAND_TAGLINE} Build, track and share custom stock indices.`,
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: BRAND_LIGHT.paper,
    theme_color: BRAND_LIGHT.paper,
    categories: ["finance", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Create index", url: "/create" },
      { name: "Explore", url: "/explore" },
      { name: "My Indices", url: "/library" },
    ],
  };
}
