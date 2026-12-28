import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["undici"],
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
};
export default config;
