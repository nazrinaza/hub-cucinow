import type { NextConfig } from "next";

// The CRM is fully per-user and real-time, so we don't use Cache Components /
// partial prerendering: every page and API route is rendered at request time.
const nextConfig: NextConfig = {
  serverExternalPackages: ["bullmq", "ioredis", "@prisma/client", "socket.io"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
