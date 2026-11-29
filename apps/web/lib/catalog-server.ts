import { brands, getDb, partOffersCurrent, parts, retailers } from "@rig/db";
import { filterVisibleOffers, isOfferUsableForOptimization } from "@rig/pricing";
import { CatalogPartSchema } from "@rig/schema";
import { asc, eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import type {
  CatalogOffer,
  CatalogRetailerInfo,
  CatalogSnapshot,
  CatalogSnapshotPart,
} from "./catalog-types";
import { getNow, isDemoMode } from "./now";

async function queryCatalogSnapshot(demo: boolean): Promise<CatalogSnapshot> {
  const db = getDb();
  const now = getNow();

  const [brandRows, retailerRows, partRows, offerRows] = await Promise.all([
    db.select().from(brands).orderBy(asc(brands.id)),
    db.select().from(retailers).orderBy(asc(retailers.id)),
    db.select().from(parts).where(eq(parts.status, "active")).orderBy(asc(parts.shortId)),
    db.select().from(partOffersCurrent),
  ]);

  const brandNameById = new Map(brandRows.map((b) => [b.id, b.name]));
  const retailerMap: Record<string, CatalogRetailerInfo> = {};
  for (const r of retailerRows) {
    retailerMap[r.id] = { id: r.id, name: r.name, baseUrl: r.baseUrl };
  }

  const offersByPart = new Map<string, CatalogOffer[]>();
  for (const row of offerRows) {
    if (!demo && row.source === "seed") continue;
    const list = offersByPart.get(row.partId) ?? [];
    list.push({
      retailerId: row.retailerId,
      priceInr: row.priceInr,
      mrpInr: row.mrpInr,
      stock: row.stock,
      seenAt: row.lastSeenAt.toISOString(),
      url: row.url,
      source: row.source,
    });
    offersByPart.set(row.partId, list);
  }

  const snapshotParts: CatalogSnapshotPart[] = [];
  for (const row of partRows) {
    const parsed = CatalogPartSchema.parse({
      id: row.id,
      shortId: row.shortId,
      category: row.category,
      brandId: row.brandId,
      name: row.name,
      series: row.series,
      mpns: row.mpns,
      releaseYear: row.releaseYear,
      specVersion: row.specVersion,
      specConfidence: row.specConfidence,
      specSources: row.specSources,
      perf: row.perf,
      status: row.status,
      specs: row.specs,
    });

    const visibleOffers = filterVisibleOffers(offersByPart.get(row.id) ?? [], now).sort((a, b) => {
      if (a.freshness !== b.freshness) return a.freshness === "live" ? -1 : 1;
      if (a.stock === "in_stock" && b.stock !== "in_stock") return -1;
      if (a.stock !== "in_stock" && b.stock === "in_stock") return 1;
      if (a.priceInr !== b.priceInr) return a.priceInr - b.priceInr;
      return a.retailerId.localeCompare(b.retailerId);
    });

    const bestInStock = visibleOffers.find((o) => isOfferUsableForOptimization(o, now)) ?? null;

    snapshotParts.push({
      ...parsed,
      brand: brandNameById.get(row.brandId) ?? row.brandId,
      best: bestInStock,
      offers: visibleOffers,
    });
  }

  return {
    generatedAt: now.toISOString(),
    demo,
    retailers: retailerMap,
    parts: snapshotParts,
  };
}

export async function buildCatalogSnapshot(): Promise<CatalogSnapshot> {
  const demo = isDemoMode();
  const clockKey = process.env.APP_NOW ?? "live";
  try {
    const cached = unstable_cache(
      () => queryCatalogSnapshot(demo),
      ["rig-catalog-snapshot", String(demo), clockKey],
      { tags: ["catalog", "prices"], revalidate: 3600 },
    );
    return await cached();
  } catch {
    // Fallback outside Next.js request/incremental-cache context (e.g. direct unit calls)
    return queryCatalogSnapshot(demo);
  }
}
