import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Playwright is a runtime-only fallback used by the scraping pipeline. It must
  // never be bundled into the Next.js server output.
  serverExternalPackages: ["playwright", "@mendable/firecrawl-js"],
};

export default nextConfig;
