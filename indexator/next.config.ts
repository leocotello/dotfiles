import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets several dev/build instances run side by side (e.g. e2e tests next to `next dev`).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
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
