import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // `pg` and argon2 are native/server-only packages; keep them out of the bundle.
  serverExternalPackages: ["pg", "@node-rs/argon2", "pino"],
  experimental: {
    agentUpgrade: "security",
    // Size build workers by available memory (the dev machine has little free virtual memory).
    memoryBasedWorkersCount: true,
    // Uploads go through Server Actions (default limit is 1 MB): clinician documents up to 8 MB,
    // a referral with its diagnostic images up to 30 MB in total (each image ≤ 15 MB), and a
    // training video up to 60 MB.
    serverActions: { bodySizeLimit: "64mb" },
    ...(process.env.NEXT_BUILD_CPUS ? { cpus: Number(process.env.NEXT_BUILD_CPUS) } : {}),
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Owner invoice links (/i/<token>): the token is the authorization, so it must not leak
      // through the Referer header, search engines or shared caches.
      {
        source: "/i/:token",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      // The owner's home-exercise program link (/h/<token>): same rules as the invoice link.
      {
        source: "/h/:token",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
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
