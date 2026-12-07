import type { NextConfig } from "next";
const config: NextConfig = {
  webpack(config, { webpack, isServer }) {
    if (isServer)
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(
          /^cloudflare:workers$/,
          process.cwd() + "/app/api/room/local.ts",
        ),
      );
    return config;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};
export default config;
