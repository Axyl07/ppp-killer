import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type CatalogPart, CatalogPartSchema, PART_CATEGORIES } from "@rig/schema";
import { asc, eq, isNull, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "../schema.ts";
import {
  brands,
  listings,
  partPriceDaily,
  parts,
  priceObservations,
  retailers,
} from "../schema.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = join(__dirname, "../../../..");

export const DEFAULT_SEED_NOW = "2026-11-01T12:00:00+05:30";
export const SEED_HISTORY_DAYS = 120;
const SEED_PRNG_KEY = 2026;

export type SeedableDb = PgDatabase<PgQueryResultHKT, typeof schema>;

interface BrandRow {
  id: string;
  name: string;
}

interface RetailerRow {
  id: string;
  name: string;
  baseUrl: string;
  platform: "woocommerce" | "opencart" | "shopify" | "custom";
  enabled: boolean;
  minDelayMs: number;
  notes?: string;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundToInrStep(value: number): number {
  const rounded = Math.max(100, Math.round(value / 50) * 50);
  return rounded >= 1000 ? rounded - 1 : rounded;
}

function formatIstDay(date: Date): string {
  const partsFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return partsFmt.format(date);
}

export function loadSeedCatalog(rootDir = REPO_ROOT): {
  brands: BrandRow[];
  retailers: RetailerRow[];
  parts: CatalogPart[];
  seedPrices: Record<string, number>;
} {
  const brandRows = JSON.parse(
    readFileSync(join(rootDir, "data/brands.json"), "utf8"),
  ) as BrandRow[];
  const retailerRows = JSON.parse(
    readFileSync(join(rootDir, "data/retailers.json"), "utf8"),
  ) as RetailerRow[];
  const seedPrices = JSON.parse(
    readFileSync(join(rootDir, "data/seed-prices.json"), "utf8"),
  ) as Record<string, number>;

  const allParts: CatalogPart[] = [];
  for (const cat of PART_CATEGORIES) {
    const raw = JSON.parse(
      readFileSync(join(rootDir, `data/catalog/${cat}.json`), "utf8"),
    ) as unknown[];
    for (const item of raw) {
      allParts.push(CatalogPartSchema.parse(item));
    }
  }

  return { brands: brandRows, retailers: retailerRows, parts: allParts, seedPrices };
}

export interface SeedSummary {
  brands: number;
  retailers: number;
  parts: number;
  listings: number;
  observations: number;
  dailyRollups: number;
}

export async function seedDatabase(
  db: SeedableDb,
  options?: { rootDir?: string; nowIso?: string; includeDemoHistory?: boolean; partLimit?: number },
): Promise<SeedSummary> {
  const rootDir = options?.rootDir ?? REPO_ROOT;
  const now = new Date(options?.nowIso ?? process.env.APP_NOW ?? DEFAULT_SEED_NOW);
  const includeDemoHistory = options?.includeDemoHistory ?? true;

  const data = loadSeedCatalog(rootDir);
  const selectedParts =
    options?.partLimit !== undefined ? data.parts.slice(0, options.partLimit) : data.parts;

  // 1. Upsert brands
  for (const b of data.brands) {
    await db
      .insert(brands)
      .values({ id: b.id, name: b.name })
      .onConflictDoUpdate({ target: brands.id, set: { name: b.name } });
  }

  // 2. Upsert retailers
  for (const r of data.retailers) {
    await db
      .insert(retailers)
      .values({
        id: r.id,
        name: r.name,
        baseUrl: r.baseUrl,
        platform: r.platform,
        enabled: r.enabled,
        minDelayMs: r.minDelayMs,
        notes: r.notes ?? null,
      })
      .onConflictDoUpdate({
        target: retailers.id,
        set: {
          name: r.name,
          baseUrl: r.baseUrl,
          platform: r.platform,
          enabled: r.enabled,
          minDelayMs: r.minDelayMs,
          notes: r.notes ?? null,
        },
      });
  }

  // 3. Upsert canonical parts
  for (const p of selectedParts) {
    await db
      .insert(parts)
      .values({
        id: p.id,
        shortId: p.shortId,
        category: p.category,
        brandId: p.brandId,
        name: p.name,
        series: p.series ?? null,
        mpns: p.mpns,
        releaseYear: p.releaseYear ?? null,
        specs: p.specs,
        specVersion: p.specVersion,
        specConfidence: p.specConfidence,
        specSources: p.specSources,
        perf: p.perf ?? null,
        status: p.status,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: parts.id,
        set: {
          shortId: p.shortId,
          category: p.category,
          brandId: p.brandId,
          name: p.name,
          series: p.series ?? null,
          mpns: p.mpns,
          releaseYear: p.releaseYear ?? null,
          specs: p.specs,
          specVersion: p.specVersion,
          specConfidence: p.specConfidence,
          specSources: p.specSources,
          perf: p.perf ?? null,
          status: p.status,
          updatedAt: now,
        },
      });
  }

  if (!includeDemoHistory) {
    return {
      brands: data.brands.length,
      retailers: data.retailers.length,
      parts: selectedParts.length,
      listings: 0,
      observations: 0,
      dailyRollups: 0,
    };
  }

  // 4. Deterministic demo listings + 120-day change-point observations + IST daily rollups
  const rand = mulberry32(SEED_PRNG_KEY);
  const demoRetailers = data.retailers.slice(0, 4); // PrimeABGB, MDComputers, Vedant, EliteHubs
  const dayMs = 24 * 60 * 60 * 1000;
  const startTime = new Date(now.getTime() - (SEED_HISTORY_DAYS - 1) * dayMs);

  // Clear existing synthetic observations & rollups before regenerating cleanly
  await db.delete(partPriceDaily).where(eq(partPriceDaily.source, "seed"));
  await db.delete(priceObservations).where(eq(priceObservations.source, "seed"));

  const allObsToInsert: Array<typeof priceObservations.$inferInsert> = [];
  const allDailyToInsert: Array<typeof partPriceDaily.$inferInsert> = [];
  let listingCount = 0;

  for (const part of selectedParts) {
    const basePrice = data.seedPrices[part.id];
    if (basePrice === undefined) {
      throw new Error(`Missing seed price for ${part.id}`);
    }

    // Choose 2 to 4 retailers deterministically (always including PrimeABGB & MDComputers)
    const count = 2 + Math.floor(rand() * 3); // 2, 3, or 4
    const chosenRetailers = demoRetailers.slice(0, count);

    // Track daily state across chosen retailers for IST rollup
    const dailyTracker: Array<{
      dayStr: string;
      inStockPrices: number[];
      allPrices: number[];
    }> = [];
    for (let d = 0; d < SEED_HISTORY_DAYS; d += 1) {
      const dayDate = new Date(startTime.getTime() + d * dayMs);
      dailyTracker.push({
        dayStr: formatIstDay(dayDate),
        inStockPrices: [],
        allPrices: [],
      });
    }

    for (let rIdx = 0; rIdx < chosenRetailers.length; rIdx += 1) {
      const retailer = chosenRetailers[rIdx];
      if (!retailer) continue;

      const sku = `SEED-${part.shortId}-${retailer.id.toUpperCase()}`;
      const retailerBias = 0.97 + rIdx * 0.02 + rand() * 0.03;

      // Build change-point intervals over [0 .. SEED_HISTORY_DAYS - 1]
      interface Interval {
        startDay: number;
        endDay: number | null;
        price: number;
        stock: "in_stock" | "out_of_stock";
      }

      const intervals: Interval[] = [];
      let cursor = 0;
      let currentPrice = roundToInrStep(basePrice * retailerBias);
      let currentStock: "in_stock" | "out_of_stock" = "in_stock";

      while (cursor < SEED_HISTORY_DAYS) {
        const span = 3 + Math.floor(rand() * 12); // 3 to 14 days between changes
        const nextCursor = cursor + span;
        const isLast = nextCursor >= SEED_HISTORY_DAYS;

        // Guarantee at least one retailer (rIdx === 0) is in_stock at the end for reliable demos
        const finalStock: "in_stock" | "out_of_stock" =
          isLast && rIdx === 0 ? "in_stock" : currentStock;

        intervals.push({
          startDay: cursor,
          endDay: isLast ? null : nextCursor,
          price: currentPrice,
          stock: finalStock,
        });

        const endIdx = isLast ? SEED_HISTORY_DAYS : nextCursor;
        for (let d = cursor; d < endIdx; d += 1) {
          const bucket = dailyTracker[d];
          if (!bucket) continue;
          bucket.allPrices.push(currentPrice);
          if (finalStock === "in_stock") {
            bucket.inStockPrices.push(currentPrice);
          }
        }

        if (isLast) break;
        cursor = nextCursor;

        // Step change: either slight price drift (-5%..+5%) or brief out-of-stock flip
        const roll = rand();
        if (roll < 0.14) {
          currentStock = currentStock === "in_stock" ? "out_of_stock" : "in_stock";
        } else {
          const factor = 0.95 + rand() * 0.1;
          const clamped = Math.min(
            basePrice * 1.15,
            Math.max(basePrice * 0.85, currentPrice * factor),
          );
          const nextPrice = roundToInrStep(clamped);
          currentPrice = nextPrice === currentPrice ? currentPrice + 50 : nextPrice;
          currentStock = "in_stock";
        }
      }

      const latest = intervals[intervals.length - 1];
      if (!latest) continue;

      const mrp = roundToInrStep(latest.price * 1.14);
      const listingUrl = `${retailer.baseUrl}/product/${part.id}`;

      const [upserted] = await db
        .insert(listings)
        .values({
          retailerId: retailer.id,
          retailerSku: sku,
          url: listingUrl,
          titleRaw: part.name,
          mpnRaw: part.mpns[0] ?? null,
          categoryHint: part.category,
          partId: part.id,
          matchMethod: "mpn",
          matchStatus: "confirmed",
          matchScore: 1,
          priceInr: latest.price,
          mrpInr: mrp,
          stock: latest.stock,
          priceFlag: null,
          source: "seed",
          firstSeenAt: startTime,
          lastSeenAt: now,
          missCount: 0,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: [listings.retailerId, listings.retailerSku],
          set: {
            url: listingUrl,
            titleRaw: part.name,
            mpnRaw: part.mpns[0] ?? null,
            categoryHint: part.category,
            partId: part.id,
            matchMethod: "mpn",
            matchStatus: "confirmed",
            matchScore: 1,
            priceInr: latest.price,
            mrpInr: mrp,
            stock: latest.stock,
            priceFlag: null,
            source: "seed",
            firstSeenAt: startTime,
            lastSeenAt: now,
            missCount: 0,
            isActive: true,
          },
        })
        .returning({ id: listings.id });

      if (!upserted) continue;
      listingCount += 1;

      for (const iv of intervals) {
        allObsToInsert.push({
          listingId: upserted.id,
          priceInr: iv.price,
          stock: iv.stock,
          validFrom: new Date(startTime.getTime() + iv.startDay * dayMs),
          validTo: iv.endDay === null ? null : new Date(startTime.getTime() + iv.endDay * dayMs),
          source: "seed",
        });
      }
    }

    for (const dayEntry of dailyTracker) {
      allDailyToInsert.push({
        partId: part.id,
        day: dayEntry.dayStr,
        minPriceInr: dayEntry.inStockPrices.length > 0 ? Math.min(...dayEntry.inStockPrices) : null,
        minAnyPriceInr: dayEntry.allPrices.length > 0 ? Math.min(...dayEntry.allPrices) : null,
        inStockRetailers: dayEntry.inStockPrices.length,
        source: "seed",
      });
    }
  }

  // Batch inserts to stay well below Postgres parameter limits
  const BATCH = 500;
  for (let i = 0; i < allObsToInsert.length; i += BATCH) {
    await db.insert(priceObservations).values(allObsToInsert.slice(i, i + BATCH));
  }
  for (let i = 0; i < allDailyToInsert.length; i += BATCH) {
    await db.insert(partPriceDaily).values(allDailyToInsert.slice(i, i + BATCH));
  }

  return {
    brands: data.brands.length,
    retailers: data.retailers.length,
    parts: selectedParts.length,
    listings: listingCount,
    observations: allObsToInsert.length,
    dailyRollups: allDailyToInsert.length,
  };
}

export async function purgeSeedData(db: SeedableDb): Promise<{
  daily: number;
  observations: number;
  listings: number;
}> {
  const deletedDaily = await db
    .delete(partPriceDaily)
    .where(eq(partPriceDaily.source, "seed"))
    .returning({ partId: partPriceDaily.partId });
  const deletedObs = await db
    .delete(priceObservations)
    .where(eq(priceObservations.source, "seed"))
    .returning({ id: priceObservations.id });
  const deletedListings = await db
    .delete(listings)
    .where(eq(listings.source, "seed"))
    .returning({ id: listings.id });

  return {
    daily: deletedDaily.length,
    observations: deletedObs.length,
    listings: deletedListings.length,
  };
}

export async function computeSeedChecksum(db: SeedableDb): Promise<{
  sha256: string;
  counts: Record<string, number>;
}> {
  const bRows = await db.select().from(brands).orderBy(asc(brands.id));
  const rRows = await db.select().from(retailers).orderBy(asc(retailers.id));
  const pRows = await db
    .select({
      id: parts.id,
      shortId: parts.shortId,
      category: parts.category,
      name: parts.name,
      specConfidence: parts.specConfidence,
    })
    .from(parts)
    .orderBy(asc(parts.id));
  const lRows = await db
    .select({
      retailerId: listings.retailerId,
      retailerSku: listings.retailerSku,
      partId: listings.partId,
      priceInr: listings.priceInr,
      stock: listings.stock,
      source: listings.source,
    })
    .from(listings)
    .orderBy(asc(listings.retailerId), asc(listings.retailerSku));
  const oRows = await db
    .select({
      retailerId: listings.retailerId,
      retailerSku: listings.retailerSku,
      priceInr: priceObservations.priceInr,
      stock: priceObservations.stock,
      validFrom: priceObservations.validFrom,
      validTo: priceObservations.validTo,
      source: priceObservations.source,
    })
    .from(priceObservations)
    .innerJoin(listings, eq(priceObservations.listingId, listings.id))
    .orderBy(asc(listings.retailerId), asc(listings.retailerSku), asc(priceObservations.validFrom));
  const dRows = await db
    .select()
    .from(partPriceDaily)
    .orderBy(asc(partPriceDaily.partId), asc(partPriceDaily.day));

  const payload = JSON.stringify({
    brands: bRows,
    retailers: rRows,
    parts: pRows,
    listings: lRows,
    observations: oRows,
    daily: dRows,
  });

  // Sanity verify open-observation invariant
  const openCountRows = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(priceObservations)
    .where(isNull(priceObservations.validTo));
  const openCount = Number(openCountRows[0]?.c ?? 0);

  return {
    sha256: createHash("sha256").update(payload).digest("hex"),
    counts: {
      brands: bRows.length,
      retailers: rRows.length,
      parts: pRows.length,
      listings: lRows.length,
      observations: oRows.length,
      openObservations: openCount,
      daily: dRows.length,
    },
  };
}
