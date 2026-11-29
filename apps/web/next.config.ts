import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@rig/schema", "@rig/db", "@rig/engine", "@rig/pricing"],
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
