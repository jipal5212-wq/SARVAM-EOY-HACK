import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  async redirects() {
    if (process.env.VERCEL_ENV !== "production") {
      return [];
    }
    return [
      {
        source: "/:path*",
        has: [
          {
            type: "host",
            value: "sarvam-eoy-hack.*\\.vercel\\.app",
          },
        ],
        destination: "https://f-cp.vercel.app/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
