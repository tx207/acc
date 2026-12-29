import type { NextConfig } from "next";

// This app stores user data in browser localStorage and is deployed as a static site.
// The GitHub Pages workflow sets this for project repositories.
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  assetPrefix: basePath,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
