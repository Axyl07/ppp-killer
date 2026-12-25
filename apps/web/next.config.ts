import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@rig/schema", "@rig/db", "@rig/engine", "@rig/pricing", "@rig/recommender"],
  poweredByHeader: false,
  images: {
    unoptimized: true,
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
    ];
  },
};

export default nextConfig;
