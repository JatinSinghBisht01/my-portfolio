import type { NextConfig } from "next";

const snapshot = process.env.REVIEW_EXPORT === "1";
const config: NextConfig = {
  ...(snapshot ? { output: "export", basePath: "/foundation", distDir: "out" } : {}),
  trailingSlash: true,
  env: { REVIEW_EXPORT: snapshot ? "1" : "0" }, images: { unoptimized: true },
  poweredByHeader: false,
};
export default config;
