import { getDb, partOffersCurrent, parts, retailers } from "@rig/db";
import type { PartCategory } from "@rig/schema";
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { decodeHtmlEntities } from "./html-entities";
import { getNow, isDemoMode } from "./now";

export interface RealPriceDrop {
  partId: string;
  category: PartCategory;
  name: string;
  retailerName: string;
  priceInr: number;
  mrpInr: number;
  dropPct: number;
}

const FRESH_WINDOW_MS = 36 * 60 * 60 * 1000;
const MEM_TTL_MS = 5 * 60 * 1000;
const dropsMemCache = new Map<string, { expiresAt: number; data: RealPriceDrop[] }>();

async function queryRecentRealPriceDrops(limit: number): Promise<RealPriceDrop[]> {
  try {
    const db = getDb();
    const now = getNow();
    const freshCutoff = new Date(now.getTime() - FRESH_WINDOW_MS);

    const dropPctExpr = sql<number>`round(((${partOffersCurrent.mrpInr} - ${partOffersCurrent.priceInr})::numeric / ${partOffersCurrent.mrpInr}::numeric) * 100)::int`;

    const rows = await db
      .select({
        partId: parts.id,
        category: parts.category,
        name: parts.name,
        retailerName: retailers.name,
        priceInr: partOffersCurrent.priceInr,
        mrpInr: partOffersCurrent.mrpInr,
        dropPct: dropPctExpr,
      })
      .from(partOffersCurrent)
      .innerJoin(parts, eq(parts.id, partOffersCurrent.partId))
      .innerJoin(retailers, eq(retailers.id, partOffersCurrent.retailerId))
      .where(
        and(
          eq(partOffersCurrent.source, "scrape"),
          eq(partOffersCurrent.stock, "in_stock"),
          eq(parts.status, "active"),
          gte(partOffersCurrent.lastSeenAt, freshCutoff),
          isNotNull(partOffersCurrent.mrpInr),
          sql`${partOffersCurrent.mrpInr} > ${partOffersCurrent.priceInr}`,
          sql`${partOffersCurrent.mrpInr} <= ${partOffersCurrent.priceInr} * 2.25`,
          sql`round(((${partOffersCurrent.mrpInr} - ${partOffersCurrent.priceInr})::numeric / ${partOffersCurrent.mrpInr}::numeric) * 100) BETWEEN 5 AND 55`,
        ),
      )
      .orderBy(desc(dropPctExpr), parts.id)
      .limit(limit * 4);

    const seen = new Set<string>();
    const out: RealPriceDrop[] = [];
    for (const row of rows) {
      if (seen.has(row.partId) || row.mrpInr === null) continue;
      seen.add(row.partId);
      out.push({
        partId: row.partId,
        category: row.category as PartCategory,
        name: decodeHtmlEntities(row.name),
        retailerName: row.retailerName,
        priceInr: row.priceInr,
        mrpInr: row.mrpInr,
        dropPct: Number(row.dropPct),
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Returns recent real scraped price drops (strictly source='scrape', never synthetic seed data).
 * Uses a single indexed SQL JOIN + Next.js unstable_cache + warm Lambda memory cache.
 */
export async function getRecentRealPriceDrops(limit = 4): Promise<RealPriceDrop[]> {
  const clockKey = process.env.APP_NOW ?? "live";
  const demo = isDemoMode();
  const memKey = `${limit}:${demo}:${clockKey}`;

  // Skip in-memory cache when clock is frozen (test determinism)
  if (clockKey === "live") {
    const hit = dropsMemCache.get(memKey);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data;
    }
  }

  let data: RealPriceDrop[];
  try {
    const cached = unstable_cache(
      () => queryRecentRealPriceDrops(limit),
      ["rig-home-drops", String(limit), String(demo), clockKey],
      { tags: ["prices", "drops"], revalidate: 900 },
    );
    data = await cached();
  } catch {
    data = await queryRecentRealPriceDrops(limit);
  }

  if (clockKey === "live") {
    dropsMemCache.set(memKey, { expiresAt: Date.now() + MEM_TTL_MS, data });
  }
  return data;
}
