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
import { enrichSpecsFromTitle } from "./enrich-specs";
import { decodeHtmlEntities } from "./html-entities";
import { getNow, isDemoMode } from "./now";

const CURATED_SHORT_ID_MAX = 10_000;
const MEM_TTL_MS = 5 * 60 * 1000;
const snapshotMemCache = new Map<string, { expiresAt: number; data: CatalogSnapshot }>();

function assembleSnapshotParts(
  partRows: Array<{
    id: string;
    shortId: number;
    category: string;
    brandId: string;
    name: string;
    series: string | null;
    mpns: string[];
    releaseYear: number | null;
    specVersion: number;
    specConfidence: string;
    specSources: unknown;
    perf: unknown;
    imageUrl: string | null;
    status: string;
    specs: unknown;
  }>,
  brandNameById: Map<string, string>,
  offersByPart: Map<string, CatalogOffer[]>,
  now: Date,
  opts: { requireOfferForAuto: boolean; leanList: boolean },
): CatalogSnapshotPart[] {
  const snapshotParts: CatalogSnapshotPart[] = [];
  for (const row of partRows) {
    const cleanName = decodeHtmlEntities(row.name);
    const enrichedSpecs = enrichSpecsFromTitle(row.category as PartCategory, cleanName, row.specs);

    const parsedResult = CatalogPartSchema.safeParse({
      id: row.id,
      shortId: row.shortId,
      category: row.category,
      brandId: row.brandId,
      name: cleanName,
      series: row.series,
      mpns: opts.leanList ? [] : row.mpns,
      releaseYear: row.releaseYear,
      specVersion: row.specVersion,
      specConfidence: row.specConfidence,
      specSources: opts.leanList ? [] : row.specSources,
      perf: row.perf,
      status: row.status,
      specs: enrichedSpecs,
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
    if (opts.requireOfferForAuto && isAutoPart && visibleOffers.length === 0) {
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

  const [brandRows, retailerRows, partRows, offerRows] = await Promise.all([
    db.select().from(brands).orderBy(asc(brands.id)),
    db.select().from(retailers).orderBy(asc(retailers.id)),
    db.select().from(parts).where(partFilter).orderBy(asc(parts.shortId)),
    db
      .select({
        partId: partOffersCurrent.partId,
        retailerId: partOffersCurrent.retailerId,
        priceInr: partOffersCurrent.priceInr,
        mrpInr: partOffersCurrent.mrpInr,
        stock: partOffersCurrent.stock,
        lastSeenAt: partOffersCurrent.lastSeenAt,
        url: partOffersCurrent.url,
        source: partOffersCurrent.source,
      })
      .from(partOffersCurrent)
      .innerJoin(parts, eq(parts.id, partOffersCurrent.partId))
      .where(partFilter),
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

  const snapshotParts = assembleSnapshotParts(partRows, brandNameById, offersByPart, now, {
    requireOfferForAuto: false,
    leanList: false,
  });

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
  const catFilter = and(eq(parts.status, "active"), eq(parts.category, category));

  // Run all 4 queries in parallel — using an SQL INNER JOIN instead of a 2,500-element IN (...) clause!
  const [brandRows, retailerRows, partRows, offerRows] = await Promise.all([
    db.select().from(brands).orderBy(asc(brands.id)),
    db.select().from(retailers).orderBy(asc(retailers.id)),
    db
      .select({
        id: parts.id,
        shortId: parts.shortId,
        category: parts.category,
        brandId: parts.brandId,
        name: parts.name,
        series: parts.series,
        mpns: parts.mpns,
        releaseYear: parts.releaseYear,
        specVersion: parts.specVersion,
        specConfidence: parts.specConfidence,
        specSources: parts.specSources,
        perf: parts.perf,
        imageUrl: parts.imageUrl,
        status: parts.status,
        specs: parts.specs,
      })
      .from(parts)
      .where(catFilter)
      .orderBy(asc(parts.shortId)),
    db
      .select({
        partId: partOffersCurrent.partId,
        retailerId: partOffersCurrent.retailerId,
        priceInr: partOffersCurrent.priceInr,
        mrpInr: partOffersCurrent.mrpInr,
        stock: partOffersCurrent.stock,
        lastSeenAt: partOffersCurrent.lastSeenAt,
        url: partOffersCurrent.url,
        source: partOffersCurrent.source,
      })
      .from(partOffersCurrent)
      .innerJoin(parts, eq(parts.id, partOffersCurrent.partId))
      .where(catFilter),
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

  const snapshotParts = assembleSnapshotParts(partRows, brandNameById, offersByPart, now, {
    requireOfferForAuto: true,
    leanList: true,
  });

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

  const memKey = `catalog:${demo}:${clockKey}`;
  if (clockKey === "live") {
    const hit = snapshotMemCache.get(memKey);
    if (hit && hit.expiresAt > Date.now()) return hit.data;
  }

  let data: CatalogSnapshot;
  try {
    const cached = unstable_cache(
      () => queryCatalogSnapshot(demo),
      ["rig-catalog-snapshot", String(demo), clockKey],
      { tags: ["catalog", "prices"], revalidate: 3600 },
    );
    data = await cached();
  } catch {
    data = await queryCatalogSnapshot(demo);
  }

  if (clockKey === "live") {
    snapshotMemCache.set(memKey, { expiresAt: Date.now() + MEM_TTL_MS, data });
  }
  return data;
}

export async function buildCategoryCatalogSnapshot(
  category: PartCategory,
): Promise<CatalogSnapshot> {
  const demo = isDemoMode();
  const clockKey = process.env.APP_NOW ?? "live";
  const memKey = `cat:${category}:${demo}:${clockKey}`;

  if (clockKey === "live") {
    const hit = snapshotMemCache.get(memKey);
    if (hit && hit.expiresAt > Date.now()) return hit.data;
  }

  let data: CatalogSnapshot;
  try {
    const cached = unstable_cache(
      () => queryCategoryCatalogSnapshot(demo, category),
      ["rig-category-catalog", category, String(demo), clockKey],
      { tags: ["catalog", "prices"], revalidate: 3600 },
    );
    data = await cached();
  } catch {
    data = await queryCategoryCatalogSnapshot(demo, category);
  }

  if (clockKey === "live") {
    snapshotMemCache.set(memKey, { expiresAt: Date.now() + MEM_TTL_MS, data });
  }
  return data;
}
