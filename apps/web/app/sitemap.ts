import { PART_CATEGORIES } from "@rig/schema";
import type { MetadataRoute } from "next";
import { buildCatalogSnapshot } from "@/lib/catalog-server";
import { loadFeaturedBuilds } from "@/lib/featured-server";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.APP_URL ?? "https://rigcraft.in").replace(/\/$/, "");
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${baseUrl}/build`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/recommend`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/builds`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${baseUrl}/status`, lastModified: now, changeFrequency: "hourly", priority: 0.5 },
    {
      url: `${baseUrl}/about/methodology`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];

  const categoryRoutes: MetadataRoute.Sitemap = PART_CATEGORIES.map((cat) => ({
    url: `${baseUrl}/parts/${cat}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  const featuredRoutes: MetadataRoute.Sitemap = loadFeaturedBuilds().map((fb) => ({
    url: `${baseUrl}/builds/${fb.id}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  let partRoutes: MetadataRoute.Sitemap = [];
  try {
    const snapshot = await buildCatalogSnapshot();
    partRoutes = snapshot.parts.map((part) => ({
      url: `${baseUrl}/parts/${part.category}/${part.id}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.6,
    }));
  } catch {
    // Graceful fallback if DB is unreachable at sitemap time
  }

  return [...staticRoutes, ...categoryRoutes, ...featuredRoutes, ...partRoutes];
}
