import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  // Opening the dev server from this machine's LAN address keeps hot reload working.
  allowedDevOrigins: ["192.168.1.200", "192.168.1.123"],
  // @sparticuz/chromium finds its compressed browser at run time, so the trace misses it and the card PDF fails on Vercel.
  outputFileTracingIncludes: { "/[plant]/cards/pdf": ["./node_modules/@sparticuz/chromium/bin/**"], "/[plant]/cards/zip": ["./node_modules/@sparticuz/chromium/bin/**"] },
  // Club & Run is the dashboard now; the old machine dashboard is retired and its URLs land there.
  async redirects() {
    return [
      { source: "/", destination: "/kgp/club-run", permanent: false },
      { source: "/dashboard/:path*", destination: "/kgp/club-run", permanent: false },
      // Before the plants shared one app, Kharagpur's pages had no plant in the URL: old links and bookmarks still open.
      ...["club-run", "cards", "ppc", "connectors"].map((p) => ({ source: `/${p}/:path*`, destination: `/kgp/${p}/:path*`, permanent: false })),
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
