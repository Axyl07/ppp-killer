import { brands, getDb, partOffersCurrent, parts, retailers } from "@rig/db";
import { filterVisibleOffers, isOfferUsableForOptimization } from "@rig/pricing";
import { CatalogPartSchema, type PartCategory } from "@rig/schema";
import { and, asc, eq, inArray, lt, or } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import type {
  CatalogOffer,
  CatalogRetailerInfo,
  CatalogSnapshot,
  CatalogSnapshotPart,
} from "./catalog-types";
import { decodeHtmlEntities } from "./html-entities";
import { getNow, isDemoMode } from "./now";

const CURATED_SHORT_ID_MAX = 10_000;

function assembleSnapshotParts(
  partRows: Array<typeof parts.$inferSelect>,
  brandNameById: Map<string, string>,
  offersByPart: Map<string, CatalogOffer[]>,
  now: Date,
  requireOfferForAuto: boolean,
): CatalogSnapshotPart[] {
  const snapshotParts: CatalogSnapshotPart[] = [];
  for (const row of partRows) {
    const parsedResult = CatalogPartSchema.safeParse({
      id: row.id,
      shortId: row.shortId,
      category: row.category,
      brandId: row.brandId,
      name: decodeHtmlEntities(row.name),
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
    if (!parsedResult.success) continue;

    const visibleOffers = filterVisibleOffers(offersByPart.get(row.id) ?? [], now).sort((a, b) => {
      if (a.freshness !== b.freshness) return a.freshness === "live" ? -1 : 1;
      if (a.stock === "in_stock" && b.stock !== "in_stock") return -1;
      if (a.stock !== "in_stock" && b.stock === "in_stock") return 1;
      if (a.priceInr !== b.priceInr) return a.priceInr - b.priceInr;
      return a.retailerId.localeCompare(b.retailerId);
    });

    const isAutoPart = row.shortId >= CURATED_SHORT_ID_MAX;
    if (requireOfferForAuto && isAutoPart && visibleOffers.length === 0) {
      continue;
    }

    const bestInStock = visibleOffers.find((o) => isOfferUsableForOptimization(o, now)) ?? null;

    snapshotParts.push({
      ...parsedResult.data,
      brand: brandNameById.get(row.brandId) ?? row.brandId,
      imageUrl: row.imageUrl ?? null,
      best: bestInStock,
      offers: visibleOffers,
    });
  }
  return snapshotParts;
}

async function queryCatalogSnapshot(
  demo: boolean,
  includeIds: readonly string[] = [],
): Promise<CatalogSnapshot> {
  const db = getDb();
  const now = getNow();

  const partFilter =
    includeIds.length > 0
      ? and(
          eq(parts.status, "active"),
          or(lt(parts.shortId, CURATED_SHORT_ID_MAX), inArray(parts.id, [...includeIds])),
        )
      : and(eq(parts.status, "active"), lt(parts.shortId, CURATED_SHORT_ID_MAX));

  const [brandRows, retailerRows, partRows] = await Promise.all([
    db.select().from(brands).orderBy(asc(brands.id)),
    db.select().from(retailers).orderBy(asc(retailers.id)),
    db.select().from(parts).where(partFilter).orderBy(asc(parts.shortId)),
  ]);

  const partIds = partRows.map((p) => p.id);
  const offerRows =
    partIds.length > 0
      ? await db.select().from(partOffersCurrent).where(inArray(partOffersCurrent.partId, partIds))
      : [];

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

  const snapshotParts = assembleSnapshotParts(partRows, brandNameById, offersByPart, now, false);

  return {
    generatedAt: now.toISOString(),
    demo,
    retailers: retailerMap,
    parts: snapshotParts,
  };
}

async function queryCategoryCatalogSnapshot(
  demo: boolean,
  category: PartCategory,
): Promise<CatalogSnapshot> {
  const db = getDb();
  const now = getNow();

  const [brandRows, retailerRows, partRows] = await Promise.all([
    db.select().from(brands).orderBy(asc(brands.id)),
    db.select().from(retailers).orderBy(asc(retailers.id)),
    db
      .select()
      .from(parts)
      .where(and(eq(parts.status, "active"), eq(parts.category, category)))
      .orderBy(asc(parts.shortId)),
  ]);

  const partIds = partRows.map((p) => p.id);
  const offerRows =
    partIds.length > 0
      ? await db.select().from(partOffersCurrent).where(inArray(partOffersCurrent.partId, partIds))
      : [];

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

  const snapshotParts = assembleSnapshotParts(partRows, brandNameById, offersByPart, now, true);

  return {
    generatedAt: now.toISOString(),
    demo,
    retailers: retailerMap,
    parts: snapshotParts,
  };
}

export async function buildCatalogSnapshot(opts?: {
  includeIds?: readonly string[];
}): Promise<CatalogSnapshot> {
  const demo = isDemoMode();
  const clockKey = process.env.APP_NOW ?? "live";
  const extraIds = (opts?.includeIds ?? []).filter(Boolean).slice(0, 30);

  if (extraIds.length > 0) {
    return queryCatalogSnapshot(demo, extraIds);
  }

  try {
    const cached = unstable_cache(
      () => queryCatalogSnapshot(demo),
      ["rig-catalog-snapshot", String(demo), clockKey],
      { tags: ["catalog", "prices"], revalidate: 3600 },
    );
    return await cached();
  } catch {
    return queryCatalogSnapshot(demo);
  }
}

export async function buildCategoryCatalogSnapshot(
  category: PartCategory,
): Promise<CatalogSnapshot> {
  const demo = isDemoMode();
  const clockKey = process.env.APP_NOW ?? "live";
  try {
    const cached = unstable_cache(
      () => queryCategoryCatalogSnapshot(demo, category),
      ["rig-category-catalog", category, String(demo), clockKey],
      { tags: ["catalog", "prices"], revalidate: 3600 },
    );
    return await cached();
  } catch {
    return queryCategoryCatalogSnapshot(demo, category);
  }
}
