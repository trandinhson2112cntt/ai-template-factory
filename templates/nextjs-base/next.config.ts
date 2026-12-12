import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every screen is pre-rendered from src/content/site.json. Plugins that need a
  // server (Cart checkout, Admin, Auth) add their own dynamic routes.
  reactStrictMode: true,
  images: { unoptimized: true },
};

export default nextConfig;
