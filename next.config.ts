import type { NextConfig } from "next";
import path from "node:path";

const LOADER = path.resolve(__dirname, "src/visual-edits/component-tagger-loader.js");
const isGitHubPages = process.env.GITHUB_PAGES === "true";
const isStaticExport = isGitHubPages || process.env.STATIC_EXPORT === "true";
const siteBasePath = isGitHubPages ? "/mybook-reader" : "";

const nextConfig: NextConfig = {
  // Make internal links use the GitHub Pages prefix only on Pages builds.
  env: { NEXT_PUBLIC_BASE_PATH: siteBasePath },
  ...(isStaticExport
    ? {
        output: "export" as const,
        basePath: siteBasePath,
        assetPrefix: `${siteBasePath}/`,
        trailingSlash: true,
      }
    : {}),
  images: {
    unoptimized: isStaticExport,
    remotePatterns: [
      { protocol: "https", hostname: "**" },
      { protocol: "http", hostname: "**" },
    ],
  },
  outputFileTracingRoot: path.resolve(__dirname, "../../"),
  turbopack: {
    rules: {
      "*.{jsx,tsx}": {
        loaders: [LOADER],
      },
    },
  },
};

export default nextConfig;
