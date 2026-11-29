import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type CartItem, optimizeAllModes, optimizeCart, type PricedOffer } from "../src/index.ts";

const NOW = new Date("2026-11-01T12:00:00+05:30");
const LIVE = new Date(NOW.getTime() - 2 * 3_600_000).toISOString();
const STALE = new Date(NOW.getTime() - 60 * 3_600_000).toISOString();

function offer(
  retailerId: string,
  priceInr: number,
  stock: PricedOffer["stock"] = "in_stock",
  seenAt = LIVE,
): PricedOffer {
  return {
    retailerId,
    priceInr,
    mrpInr: null,
    stock,
    seenAt,
    url: `https://${retailerId}.example.in/item`,
  };
}

describe("@rig/pricing cart optimizer — 8 hand-computed fixtures", () => {
  it("Fixture 1: empty build returns zero totals across all 3 modes", () => {
    const res = optimizeAllModes([], new Map(), NOW);
    expect(res.split.totalInr).toBe(0);
    expect(res.best_two.totalInr).toBe(0);
    expect(res.single_store.totalInr).toBe(0);
  });

  it("Fixture 2: split beats best_two beats single_store across 3 distinct stores", () => {
    const items: CartItem[] = [
      { partId: "cpu", qty: 1 },
      { partId: "gpu", qty: 1 },
      { partId: "psu", qty: 1 },
    ];
    const map = new Map<string, PricedOffer[]>([
      ["cpu", [offer("primeabgb", 18000), offer("mdcomputers", 20000), offer("vedant", 21000)]],
      ["gpu", [offer("primeabgb", 55000), offer("mdcomputers", 50000), offer("vedant", 54000)]],
      ["psu", [offer("primeabgb", 9000), offer("mdcomputers", 8500), offer("vedant", 7000)]],
    ]);

    const res = optimizeAllModes(items, map, NOW);
    // Split: 18000 (prime) + 50000 (md) + 7000 (vedant) = 75000
    expect(res.split.totalInr).toBe(75000);
    expect(res.split.storesUsed).toEqual(["mdcomputers", "primeabgb", "vedant"]);
    // Best 2: prime + md = 18000 + 50000 + 8500 = 76500 (vs md+vedant=77000, prime+vedant=79000)
    expect(res.best_two.totalInr).toBe(76500);
    expect(res.best_two.storesUsed).toEqual(["mdcomputers", "primeabgb"]);
    // Single store: md = 20000+50000+8500 = 78500 (vs prime=82000, vedant=82000)
    expect(res.single_store.totalInr).toBe(78500);
    expect(res.single_store.storesUsed).toEqual(["mdcomputers"]);
  });

  it("Fixture 3: single store already optimal — all 3 modes pick 1 store", () => {
    const items: CartItem[] = [
      { partId: "cpu", qty: 1 },
      { partId: "ram", qty: 1 },
    ];
    const map = new Map<string, PricedOffer[]>([
      ["cpu", [offer("primeabgb", 17000), offer("mdcomputers", 18000)]],
      ["ram", [offer("primeabgb", 9000), offer("mdcomputers", 9500)]],
    ]);
    const res = optimizeAllModes(items, map, NOW);
    expect(res.split.totalInr).toBe(26000);
    expect(res.best_two.totalInr).toBe(26000);
    expect(res.best_two.storesUsed).toEqual(["primeabgb"]);
    expect(res.single_store.totalInr).toBe(26000);
    expect(res.single_store.storesUsed).toEqual(["primeabgb"]);
  });

  it("Fixture 4: uncovered items are explicitly reported and coverage beats cheaper partial cart", () => {
    const items: CartItem[] = [
      { partId: "cpu", qty: 1 },
      { partId: "gpu", qty: 1 },
      { partId: "ups", qty: 1 },
    ];
    const map = new Map<string, PricedOffer[]>([
      ["cpu", [offer("primeabgb", 18000), offer("mdcomputers", 19000)]],
      ["gpu", [offer("mdcomputers", 52000)]],
      ["ups", []],
    ]);
    const single = optimizeCart("single_store", items, map, NOW);
    // mdcomputers covers 2 items (cpu+gpu), primeabgb covers only 1 -> mdcomputers MUST win
    expect(single.storesUsed).toEqual(["mdcomputers"]);
    expect(single.coveredCount).toBe(2);
    expect(single.totalInr).toBe(71000);
    expect(single.uncoveredPartIds).toEqual(["ups"]);
  });

  it("Fixture 5: stale (>36h) and out_of_stock offers are excluded from optimization", () => {
    const items: CartItem[] = [{ partId: "gpu", qty: 1 }];
    const map = new Map<string, PricedOffer[]>([
      [
        "gpu",
        [
          offer("vedant", 45000, "in_stock", STALE),
          offer("mdcomputers", 46000, "out_of_stock", LIVE),
          offer("primeabgb", 51000, "in_stock", LIVE),
        ],
      ],
    ]);
    const res = optimizeCart("split", items, map, NOW);
    expect(res.totalInr).toBe(51000);
    expect(res.storesUsed).toEqual(["primeabgb"]);
  });

  it("Fixture 6: deterministic tie-breaks prefer fewer stores then lexicographic retailerId", () => {
    const items: CartItem[] = [
      { partId: "cpu", qty: 1 },
      { partId: "ram", qty: 1 },
    ];
    const map = new Map<string, PricedOffer[]>([
      ["cpu", [offer("zstore", 10000), offer("astore", 10000)]],
      ["ram", [offer("zstore", 5000), offer("astore", 5000)]],
    ]);
    const res = optimizeAllModes(items, map, NOW);
    expect(res.split.storesUsed).toEqual(["astore"]);
    expect(res.best_two.storesUsed).toEqual(["astore"]);
    expect(res.single_store.storesUsed).toEqual(["astore"]);
  });

  it("Fixture 7: multi-quantity items multiply unitPriceInr correctly", () => {
    const items: CartItem[] = [
      { partId: "ssd", qty: 2 },
      { partId: "monitor", qty: 3 },
    ];
    const map = new Map<string, PricedOffer[]>([
      ["ssd", [offer("primeabgb", 6000), offer("mdcomputers", 6200)]],
      ["monitor", [offer("primeabgb", 22000), offer("mdcomputers", 20000)]],
    ]);
    const res = optimizeAllModes(items, map, NOW);
    // Split: 2*6000 + 3*20000 = 72000
    expect(res.split.totalInr).toBe(72000);
    expect(res.split.assignments.ssd?.lineTotalInr).toBe(12000);
    expect(res.split.assignments.monitor?.lineTotalInr).toBe(60000);
    // Single: md = 2*6200 + 3*20000 = 72400 vs prime = 12000 + 66000 = 78000
    expect(res.single_store.totalInr).toBe(72400);
    expect(res.single_store.storesUsed).toEqual(["mdcomputers"]);
  });

  it("Fixture 8: no live offers at all leaves every item uncovered cleanly", () => {
    const items: CartItem[] = [{ partId: "cpu", qty: 1 }];
    const map = new Map<string, PricedOffer[]>([
      ["cpu", [offer("primeabgb", 18000, "out_of_stock", LIVE)]],
    ]);
    const res = optimizeAllModes(items, map, NOW);
    expect(res.split.uncoveredPartIds).toEqual(["cpu"]);
    expect(res.single_store.uncoveredPartIds).toEqual(["cpu"]);
    expect(res.best_two.uncoveredPartIds).toEqual(["cpu"]);
  });
});

describe("@rig/pricing optimizer property tests", () => {
  it("property: split <= best_two <= single_store when all items are covered by every store", () => {
    const storeIds = ["mdcomputers", "primeabgb", "vedant", "elitehubs"] as const;
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            qty: fc.integer({ min: 1, max: 3 }),
            prices: fc.tuple(
              fc.integer({ min: 1000, max: 90000 }),
              fc.integer({ min: 1000, max: 90000 }),
              fc.integer({ min: 1000, max: 90000 }),
              fc.integer({ min: 1000, max: 90000 }),
            ),
          }),
          { minLength: 1, maxLength: 6 },
        ),
        (rawItems) => {
          const items: CartItem[] = rawItems.map((it, idx) => ({
            partId: `p-${idx}`,
            qty: it.qty,
          }));
          const map = new Map<string, PricedOffer[]>();
          rawItems.forEach((it, idx) => {
            map.set(
              `p-${idx}`,
              storeIds.map((s, sIdx) => offer(s, it.prices[sIdx] as number)),
            );
          });

          const res = optimizeAllModes(items, map, NOW);
          expect(res.split.coveredCount).toBe(items.length);
          expect(res.best_two.coveredCount).toBe(items.length);
          expect(res.single_store.coveredCount).toBe(items.length);
          expect(res.split.totalInr).toBeLessThanOrEqual(res.best_two.totalInr);
          expect(res.best_two.totalInr).toBeLessThanOrEqual(res.single_store.totalInr);
        },
      ),
      { numRuns: 100 },
    );
  });
});
