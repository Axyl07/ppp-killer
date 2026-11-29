import { isOfferUsableForOptimization, type PricedOffer } from "./freshness.ts";

export type OptimizerMode = "split" | "single_store" | "best_two";

export interface CartItem {
  partId: string;
  qty: number;
}

export interface OptimizedAssignment {
  partId: string;
  qty: number;
  retailerId: string;
  unitPriceInr: number;
  lineTotalInr: number;
  url: string;
}

export interface OptimizerResult {
  mode: OptimizerMode;
  totalInr: number;
  storesUsed: string[];
  assignments: Record<string, OptimizedAssignment>;
  uncoveredPartIds: string[];
  coveredCount: number;
  totalItemsCount: number;
}

function compareRetailerLists(a: readonly string[], b: readonly string[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const cmp = (a[i] ?? "").localeCompare(b[i] ?? "");
    if (cmp !== 0) return cmp;
  }
  return a.length - b.length;
}

/**
 * Deterministic comparator:
 * 1) Maximize coveredCount (never drop coverable items to look cheaper)
 * 2) Minimize totalInr
 * 3) Minimize storesUsed.length
 * 4) Lexicographic sorted storesUsed
 */
function isBetterCandidate(candidate: OptimizerResult, currentBest: OptimizerResult): boolean {
  if (candidate.coveredCount !== currentBest.coveredCount) {
    return candidate.coveredCount > currentBest.coveredCount;
  }
  if (candidate.totalInr !== currentBest.totalInr) {
    return candidate.totalInr < currentBest.totalInr;
  }
  if (candidate.storesUsed.length !== currentBest.storesUsed.length) {
    return candidate.storesUsed.length < currentBest.storesUsed.length;
  }
  return compareRetailerLists(candidate.storesUsed, currentBest.storesUsed) < 0;
}

function evaluateRestrictedStores(
  mode: OptimizerMode,
  items: readonly CartItem[],
  liveByPart: ReadonlyMap<string, readonly PricedOffer[]>,
  allowedRetailers: ReadonlySet<string> | null,
): OptimizerResult {
  const assignments: Record<string, OptimizedAssignment> = {};
  const uncoveredPartIds: string[] = [];
  const usedStores = new Set<string>();
  let totalInr = 0;

  for (const item of items) {
    const offers = liveByPart.get(item.partId) ?? [];
    let bestOffer: PricedOffer | null = null;
    for (const offer of offers) {
      if (allowedRetailers && !allowedRetailers.has(offer.retailerId)) continue;
      if (
        !bestOffer ||
        offer.priceInr < bestOffer.priceInr ||
        (offer.priceInr === bestOffer.priceInr &&
          offer.retailerId.localeCompare(bestOffer.retailerId) < 0)
      ) {
        bestOffer = offer;
      }
    }

    if (bestOffer) {
      const lineTotalInr = bestOffer.priceInr * item.qty;
      totalInr += lineTotalInr;
      usedStores.add(bestOffer.retailerId);
      assignments[item.partId] = {
        partId: item.partId,
        qty: item.qty,
        retailerId: bestOffer.retailerId,
        unitPriceInr: bestOffer.priceInr,
        lineTotalInr,
        url: bestOffer.url,
      };
    } else {
      uncoveredPartIds.push(item.partId);
    }
  }

  return {
    mode,
    totalInr,
    storesUsed: [...usedStores].sort(),
    assignments,
    uncoveredPartIds,
    coveredCount: items.length - uncoveredPartIds.length,
    totalItemsCount: items.length,
  };
}

function buildLiveOfferIndex(
  items: readonly CartItem[],
  offersByPart: ReadonlyMap<string, readonly PricedOffer[]>,
  now: Date,
): { liveByPart: Map<string, PricedOffer[]>; retailers: string[] } {
  const liveByPart = new Map<string, PricedOffer[]>();
  const retailerSet = new Set<string>();

  for (const item of items) {
    const raw = offersByPart.get(item.partId) ?? [];
    const live = raw.filter((o) => isOfferUsableForOptimization(o, now));
    liveByPart.set(item.partId, live);
    for (const o of live) {
      retailerSet.add(o.retailerId);
    }
  }

  return { liveByPart, retailers: [...retailerSet].sort() };
}

export function optimizeCart(
  mode: OptimizerMode,
  items: readonly CartItem[],
  offersByPart: ReadonlyMap<string, readonly PricedOffer[]>,
  now: Date,
): OptimizerResult {
  if (items.length === 0) {
    return {
      mode,
      totalInr: 0,
      storesUsed: [],
      assignments: {},
      uncoveredPartIds: [],
      coveredCount: 0,
      totalItemsCount: 0,
    };
  }

  const { liveByPart, retailers } = buildLiveOfferIndex(items, offersByPart, now);

  if (mode === "split") {
    return evaluateRestrictedStores("split", items, liveByPart, null);
  }

  if (retailers.length === 0) {
    return evaluateRestrictedStores(mode, items, liveByPart, new Set());
  }

  if (mode === "single_store") {
    let best: OptimizerResult | null = null;
    for (const retailer of retailers) {
      const candidate = evaluateRestrictedStores(
        "single_store",
        items,
        liveByPart,
        new Set([retailer]),
      );
      if (!best || isBetterCandidate(candidate, best)) {
        best = candidate;
      }
    }
    return best as OptimizerResult;
  }

  // mode === "best_two": evaluate all 1-store and 2-store subsets
  let best: OptimizerResult | null = null;
  for (let i = 0; i < retailers.length; i += 1) {
    const rA = retailers[i] as string;
    const single = evaluateRestrictedStores("best_two", items, liveByPart, new Set([rA]));
    if (!best || isBetterCandidate(single, best)) {
      best = single;
    }
    for (let j = i + 1; j < retailers.length; j += 1) {
      const rB = retailers[j] as string;
      const pair = evaluateRestrictedStores("best_two", items, liveByPart, new Set([rA, rB]));
      if (!best || isBetterCandidate(pair, best)) {
        best = pair;
      }
    }
  }

  return best as OptimizerResult;
}

export function optimizeAllModes(
  items: readonly CartItem[],
  offersByPart: ReadonlyMap<string, readonly PricedOffer[]>,
  now: Date,
): Record<OptimizerMode, OptimizerResult> {
  return {
    split: optimizeCart("split", items, offersByPart, now),
    best_two: optimizeCart("best_two", items, offersByPart, now),
    single_store: optimizeCart("single_store", items, offersByPart, now),
  };
}
