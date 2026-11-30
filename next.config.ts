import type { NextConfig } from "next";

// All ERP pages show live, per-user data, so they render on every request.
// (Cache Components is left off on purpose to keep data flow simple.)
const nextConfig: NextConfig = {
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
