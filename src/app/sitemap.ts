import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://f-cp.vercel.app", lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    { url: "https://f-cp.vercel.app/solo", lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
    { url: "https://f-cp.vercel.app/spaces", lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
    { url: "https://f-cp.vercel.app/contests", lastModified: new Date(), changeFrequency: "weekly", priority: 0.9 },
  ];
}
