import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  outputFileTracingIncludes: {
    "/api/sri/local-connector/download": ["./assets/connector/Conector-SRI.exe"],
  },
  images: {
    qualities: [100, 70, 75],
  },
  turbopack: {},
  ...(process.env.EXA_ATI_PLESK_BUILD === "1" && {
    experimental: {
      cpus: 1,
      webpackBuildWorker: true,
      webpackMemoryOptimizations: true,
    },
  }),
  // Los demás sitios reciben solo el dominio, nunca la ruta
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "origin-when-cross-origin" },
        ],
      },
    ];
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = [
        ...(config.externals as any[]),
        '@sparticuz/chromium',
        'puppeteer-extra-plugin-stealth',
        'clone-deep',
        'playwright-extra',
      ];
    }
    return config;
  },
};

export default nextConfig;
