import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@rig/schema", "@rig/db"],
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
