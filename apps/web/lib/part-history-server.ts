import {
  brands,
  getDb,
  listings,
  partOffersCurrent,
  partPriceDaily,
  parts,
  priceObservations,
  retailers,
} from "@rig/db";
import {
  computePriceHistoryStats,
  type DailyPricePoint,
  filterVisibleOffers,
  isOfferUsableForOptimization,
  type PriceHistoryStats,
} from "@rig/pricing";
import { type CatalogPart, CatalogPartSchema, type PartCategory } from "@rig/schema";
import { asc, eq, inArray } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { enrichSpecsFromTitle } from "./enrich-specs";
import { decodeHtmlEntities } from "./html-entities";
import { getNow, isDemoMode } from "./now";

export type HistoryRange = "30d" | "90d" | "all";

export interface PartHistoryPayload {
  partId: string;
  range: HistoryRange;
  demo: boolean;
  days: DailyPricePoint[];
  perRetailer: Array<{
    retailerId: string;
    points: Array<{
      from: string;
      to: string | null;
      price: number;
      stock: string;
    }>;
  }>;
  stats: PriceHistoryStats;
}

export interface PartDetailData {
  part: CatalogPart & { brand: string; imageUrl?: string | null };
  demo: boolean;
  nowIso: string;
  retailers: Record<string, { id: string; name: string; baseUrl: string }>;
  visibleOffers: Array<{
    retailerId: string;
    priceInr: number;
    mrpInr: number | null;
    stock: "in_stock" | "out_of_stock" | "preorder" | "unknown";
    seenAt: string;
    url: string;
    freshness: "live" | "stale";
  }>;
  bestLivePriceInr: number | null;
  history: PartHistoryPayload;
}

function cutoffIsoDate(now: Date, daysBack: number): string {
  const d = new Date(now.getTime() - daysBack * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

async function queryPartHistory(
  partId: string,
  range: HistoryRange,
  demo: boolean,
): Promise<PartHistoryPayload | null> {
  const db = getDb();
  const now = getNow();

  const partRows = await db
    .select({ id: parts.id })
    .from(parts)
    .where(eq(parts.id, partId))
    .limit(1);
  if (partRows.length === 0) return null;

  const [dailyRows, listingRows, offerRows] = await Promise.all([
    db
      .select()
      .from(partPriceDaily)
      .where(eq(partPriceDaily.partId, partId))
      .orderBy(asc(partPriceDaily.day)),
    db
      .select({ id: listings.id, retailerId: listings.retailerId, source: listings.source })
      .from(listings)
      .where(eq(listings.partId, partId)),
    db.select().from(partOffersCurrent).where(eq(partOffersCurrent.partId, partId)),
  ]);

  const filteredDaily: DailyPricePoint[] = dailyRows
    .filter((r) => demo || r.source !== "seed")
    .map((r) => ({
      d: r.day,
      min: r.minPriceInr,
      minAny: r.minAnyPriceInr,
      n: r.inStockRetailers,
    }));

  const liveOffers = offerRows.filter(
    (o) =>
      (demo || o.source !== "seed") &&
      isOfferUsableForOptimization(
        { priceInr: o.priceInr, stock: o.stock, seenAt: o.lastSeenAt },
        now,
      ),
  );
  const currentBestInStock =
    liveOffers.length > 0 ? Math.min(...liveOffers.map((o) => o.priceInr)) : null;

  const stats = computePriceHistoryStats(filteredDaily, currentBestInStock);

  const rangeCutoff =
    range === "30d" ? cutoffIsoDate(now, 30) : range === "90d" ? cutoffIsoDate(now, 90) : null;
  const rangedDays = rangeCutoff
    ? filteredDaily.filter((pt) => pt.d >= rangeCutoff)
    : filteredDaily;

  const eligibleListings = listingRows.filter((l) => demo || l.source !== "seed");
  const perRetailerMap = new Map<
    string,
    Array<{ from: string; to: string | null; price: number; stock: string }>
  >();

  if (eligibleListings.length > 0) {
    const listingRetailer = new Map(eligibleListings.map((l) => [l.id, l.retailerId]));
    const listingIds = eligibleListings.map((l) => l.id);
    const obsRows = await db
      .select()
      .from(priceObservations)
      .where(inArray(priceObservations.listingId, listingIds))
      .orderBy(asc(priceObservations.validFrom));

    for (const obs of obsRows) {
      if (!demo && obs.source === "seed") continue;
      const rId = listingRetailer.get(obs.listingId);
      if (!rId) continue;
      const fromIso = obs.validFrom.toISOString();
      if (rangeCutoff && fromIso.slice(0, 10) < rangeCutoff && obs.validTo !== null) {
        if (obs.validTo.toISOString().slice(0, 10) < rangeCutoff) continue;
      }
      const list = perRetailerMap.get(rId) ?? [];
      list.push({
        from: fromIso,
        to: obs.validTo ? obs.validTo.toISOString() : null,
        price: obs.priceInr,
        stock: obs.stock,
      });
      perRetailerMap.set(rId, list);
    }
  }

  const perRetailer = [...perRetailerMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([retailerId, points]) => ({ retailerId, points }));

  return {
    partId,
    range,
    demo,
    days: rangedDays,
    perRetailer,
    stats,
  };
}

export async function getPartHistory(
  partId: string,
  range: HistoryRange,
): Promise<PartHistoryPayload | null> {
  const demo = isDemoMode();
  const clockKey = process.env.APP_NOW ?? "live";
  try {
    const cached = unstable_cache(
      () => queryPartHistory(partId, range, demo),
      ["rig-part-history", partId, range, String(demo), clockKey],
      { tags: ["prices", `part:${partId}`], revalidate: 1800 },
    );
    return await cached();
  } catch {
    return queryPartHistory(partId, range, demo);
  }
}

async function queryPartDetail(
  partId: string,
  range: HistoryRange,
  demo: boolean,
): Promise<PartDetailData | null> {
  const db = getDb();
  const now = getNow();

  const [partRows, brandRows, retailerRows, offerRows, history] = await Promise.all([
    db.select().from(parts).where(eq(parts.id, partId)).limit(1),
    db.select().from(brands),
    db.select().from(retailers),
    db.select().from(partOffersCurrent).where(eq(partOffersCurrent.partId, partId)),
    queryPartHistory(partId, range, demo),
  ]);

  const row = partRows[0];
  if (!row || !history) return null;

  const cleanName = decodeHtmlEntities(row.name);
  const parsed = CatalogPartSchema.parse({
    id: row.id,
    shortId: row.shortId,
    category: row.category,
    brandId: row.brandId,
    name: cleanName,
    series: row.series,
    mpns: row.mpns,
    releaseYear: row.releaseYear,
    specVersion: row.specVersion,
    specConfidence: row.specConfidence,
    specSources: row.specSources,
    perf: row.perf,
    status: row.status,
    specs: enrichSpecsFromTitle(row.category as PartCategory, cleanName, row.specs),
  });

  const brandName = brandRows.find((b) => b.id === row.brandId)?.name ?? row.brandId;
  const retailerMap: Record<string, { id: string; name: string; baseUrl: string }> = {};
  for (const r of retailerRows) {
    retailerMap[r.id] = { id: r.id, name: r.name, baseUrl: r.baseUrl };
  }

  const rawOffers = offerRows
    .filter((o) => demo || o.source !== "seed")
    .map((o) => ({
      retailerId: o.retailerId,
      priceInr: o.priceInr,
      mrpInr: o.mrpInr,
      stock: o.stock,
      seenAt: o.lastSeenAt.toISOString(),
      url: o.url,
    }));

  const visibleOffers = filterVisibleOffers(rawOffers, now).sort((a, b) => {
    if (a.freshness !== b.freshness) return a.freshness === "live" ? -1 : 1;
    if (a.stock === "in_stock" && b.stock !== "in_stock") return -1;
    if (a.stock !== "in_stock" && b.stock === "in_stock") return 1;
    if (a.priceInr !== b.priceInr) return a.priceInr - b.priceInr;
    return a.retailerId.localeCompare(b.retailerId);
  });

  const bestLive = visibleOffers.find((o) => o.freshness === "live" && o.stock === "in_stock");

  return {
    part: { ...parsed, brand: brandName, imageUrl: row.imageUrl ?? null },
    demo,
    nowIso: now.toISOString(),
    retailers: retailerMap,
    visibleOffers,
    bestLivePriceInr: bestLive?.priceInr ?? null,
    history,
  };
}

export async function getPartDetail(
  partId: string,
  range: HistoryRange = "90d",
): Promise<PartDetailData | null> {
  const demo = isDemoMode();
  const clockKey = process.env.APP_NOW ?? "live";
  try {
    const cached = unstable_cache(
      () => queryPartDetail(partId, range, demo),
      ["rig-part-detail", partId, range, String(demo), clockKey],
      { tags: ["prices", `part:${partId}`], revalidate: 1800 },
    );
    return await cached();
  } catch {
    return queryPartDetail(partId, range, demo);
  }
}
