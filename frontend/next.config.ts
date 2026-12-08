import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The VPS auto-deploy builds into an idle dir (.next-a / .next-b) while the other one is served.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Keep the dev badge clear of the sidebar's "Bản in hôm nay" block.
  devIndicators: { position: "bottom-right" },
  // Proxy the API through the UI's own origin; the backend stays bound to localhost.
  async rewrites() {
    const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8020";
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
