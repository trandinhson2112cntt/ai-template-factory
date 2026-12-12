import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every screen is pre-rendered from src/content/site.json. Plugins that need a
  // server (Cart checkout, Admin, Auth) add their own dynamic routes.
  reactStrictMode: true,
  // The desktop app embeds `next dev` as a live preview; hide the dev badge there.
  devIndicators: false,
  images: { unoptimized: true },
  // AI Template Studio "export static HTML": STUDIO_EXPORT=static STUDIO_DIST_DIR=.studio-export next build
  // writes plain HTML/CSS/JS to STUDIO_DIST_DIR (a separate dir, so a running preview's .next is untouched).
  output: process.env.STUDIO_EXPORT === "static" ? "export" : undefined,
  distDir: process.env.STUDIO_DIST_DIR || ".next",
};

export default nextConfig;
