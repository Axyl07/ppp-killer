import { getDb, partOffersCurrent, parts, retailers } from "@rig/db";
import { classifyOfferFreshness } from "@rig/pricing";
import type { PartCategory } from "@rig/schema";
import { and, eq } from "drizzle-orm";
import { decodeHtmlEntities } from "./html-entities";
import { getNow } from "./now";

export interface RealPriceDrop {
  partId: string;
  category: PartCategory;
  name: string;
  retailerName: string;
  priceInr: number;
  mrpInr: number;
  dropPct: number;
}

/**
 * Returns recent real scraped price drops (strictly source='scrape', never synthetic seed data).
 * Filters out implausible retailer placeholder MRPs (e.g. ₹1,00,000 MRP on a ₹2,000 cooler).
 */
export async function getRecentRealPriceDrops(limit = 4): Promise<RealPriceDrop[]> {
  try {
    const db = getDb();
    const now = getNow();
    const [offerRows, partRows, retailerRows] = await Promise.all([
      db
        .select()
        .from(partOffersCurrent)
        .where(
          and(eq(partOffersCurrent.source, "scrape"), eq(partOffersCurrent.stock, "in_stock")),
        ),
      db.select().from(parts).where(eq(parts.status, "active")),
      db.select().from(retailers),
    ]);

    const partById = new Map(partRows.map((p) => [p.id, p]));
    const retailerById = new Map(retailerRows.map((r) => [r.id, r.name]));

    const bestByPart = new Map<string, RealPriceDrop>();
    for (const o of offerRows) {
      if (classifyOfferFreshness(o.lastSeenAt, now) !== "live") continue;
      if (!o.mrpInr || o.mrpInr <= o.priceInr) continue;
      if (o.mrpInr > o.priceInr * 2.25) continue;
      const part = partById.get(o.partId);
      if (!part) continue;
      const dropPct = Math.round(((o.mrpInr - o.priceInr) / o.mrpInr) * 100);
      if (dropPct < 5 || dropPct > 55) continue;

      const existing = bestByPart.get(o.partId);
      if (!existing || dropPct > existing.dropPct || o.priceInr < existing.priceInr) {
        bestByPart.set(o.partId, {
          partId: part.id,
          category: part.category as PartCategory,
          name: decodeHtmlEntities(part.name),
          retailerName: retailerById.get(o.retailerId) ?? o.retailerId,
          priceInr: o.priceInr,
          mrpInr: o.mrpInr,
          dropPct,
        });
      }
    }

    return [...bestByPart.values()]
      .sort((a, b) =>
        b.dropPct !== a.dropPct ? b.dropPct - a.dropPct : a.partId.localeCompare(b.partId),
      )
      .slice(0, limit);
  } catch {
    return [];
  }
}
