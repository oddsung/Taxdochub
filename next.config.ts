import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const projectRoot = dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  turbopack: {
    root: projectRoot,
  },
  // Self-contained server bundle for Docker/Fly.io deploys.
  // See docs/deploy-flyio.md.
  output: "standalone",
  // Trace tells Next.js which extra files (outside the JS import graph) must
  // be copied into .next/standalone. schema.sql is read at runtime via
  // readFileSync(import.meta.url + "schema.sql") so we must include it.
  outputFileTracingIncludes: {
    "/**/*": ["lib/db/schema.sql"],
  },
};

export default nextConfig;
