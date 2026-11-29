export const LIVE_MAX_HOURS = 36;
export const STALE_MAX_HOURS = 96;

export type OfferFreshness = "live" | "stale" | "hidden";

export interface PricedOffer {
  retailerId: string;
  priceInr: number;
  mrpInr: number | null;
  stock: "in_stock" | "out_of_stock" | "preorder" | "unknown";
  seenAt: string | Date;
  url: string;
  source?: "scrape" | "seed";
}

export function getOfferAgeHours(seenAt: string | Date, now: Date): number {
  const seenMs = typeof seenAt === "string" ? Date.parse(seenAt) : seenAt.getTime();
  if (!Number.isFinite(seenMs)) return Number.POSITIVE_INFINITY;
  const diffHours = (now.getTime() - seenMs) / 3_600_000;
  return Math.max(0, diffHours);
}

/**
 * Exact freshness boundaries per execution-plan.html §17 M5:
 * - age <= 36 h -> "live"
 * - 36 h < age <= 96 h -> "stale"
 * - age > 96 h -> "hidden"
 */
export function classifyOfferFreshness(seenAt: string | Date, now: Date): OfferFreshness {
  const ageHours = getOfferAgeHours(seenAt, now);
  if (ageHours <= LIVE_MAX_HOURS) return "live";
  if (ageHours <= STALE_MAX_HOURS) return "stale";
  return "hidden";
}

export function filterVisibleOffers<T extends Pick<PricedOffer, "seenAt">>(
  offers: readonly T[],
  now: Date,
): Array<T & { freshness: "live" | "stale" }> {
  const out: Array<T & { freshness: "live" | "stale" }> = [];
  for (const offer of offers) {
    const freshness = classifyOfferFreshness(offer.seenAt, now);
    if (freshness !== "hidden") {
      out.push({ ...offer, freshness });
    }
  }
  return out;
}

export function isOfferUsableForOptimization(
  offer: Pick<PricedOffer, "seenAt" | "stock" | "priceInr">,
  now: Date,
): boolean {
  return (
    offer.stock === "in_stock" &&
    offer.priceInr > 0 &&
    classifyOfferFreshness(offer.seenAt, now) === "live"
  );
}
