import type { NextConfig } from "next";

const EDGE_SHORT_CACHE = "public, s-maxage=300, stale-while-revalidate=3600";
const EDGE_STATUS_CACHE = "public, s-maxage=120, stale-while-revalidate=600";
const EDGE_LONG_CACHE = "public, s-maxage=86400, stale-while-revalidate=604800";

const nextConfig: NextConfig = {
  transpilePackages: ["@rig/schema", "@rig/db", "@rig/engine", "@rig/pricing", "@rig/recommender"],
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  experimental: {
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
  },
  async headers() {
    return [
      {
        source: "/fonts/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/images/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/",
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: EDGE_SHORT_CACHE },
          { key: "CDN-Cache-Control", value: EDGE_SHORT_CACHE },
        ],
      },
      {
        source: "/build",
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: EDGE_SHORT_CACHE },
          { key: "CDN-Cache-Control", value: EDGE_SHORT_CACHE },
        ],
      },
      {
        source: "/parts/:category",
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: EDGE_SHORT_CACHE },
          { key: "CDN-Cache-Control", value: EDGE_SHORT_CACHE },
        ],
      },
      {
        source: "/parts/:category/:partId",
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: EDGE_SHORT_CACHE },
          { key: "CDN-Cache-Control", value: EDGE_SHORT_CACHE },
        ],
      },
      {
        source: "/recommend",
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: EDGE_SHORT_CACHE },
          { key: "CDN-Cache-Control", value: EDGE_SHORT_CACHE },
        ],
      },
      {
        source: "/builds",
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: EDGE_SHORT_CACHE },
          { key: "CDN-Cache-Control", value: EDGE_SHORT_CACHE },
        ],
      },
      {
        source: "/builds/:id",
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: EDGE_SHORT_CACHE },
          { key: "CDN-Cache-Control", value: EDGE_SHORT_CACHE },
        ],
      },
      {
        source: "/status",
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: EDGE_STATUS_CACHE },
          { key: "CDN-Cache-Control", value: EDGE_STATUS_CACHE },
        ],
      },
      {
        source: "/about/methodology",
        headers: [
          { key: "Vercel-CDN-Cache-Control", value: EDGE_LONG_CACHE },
          { key: "CDN-Cache-Control", value: EDGE_LONG_CACHE },
        ],
      },
    ];
  },
};

export default nextConfig;
