import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/solo", "/spaces"],
      disallow: ["/api/", "/spaces/"],
    },
    sitemap: "https://f-cp.vercel.app/sitemap.xml",
  };
}
