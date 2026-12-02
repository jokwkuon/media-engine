import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  logging: { incomingRequests: { ignore: [/\/api\/auth\/tiktok\/callback/] } },
  ...(process.env.MEDIA_ENGINE_PLANNER_TEST === "1" ? { distDir: ".next/planner", devIndicators: false } : {}),
  ...(process.env.MEDIA_ENGINE_PLANNER_TEST === "ollama" ? { distDir: ".next/ollama", devIndicators: false } : {}),
  partialPrefetching: true,
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
