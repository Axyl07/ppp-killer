import { describe, expect, it } from "vitest";
import {
  classifyOfferFreshness,
  computePriceHistoryStats,
  type DailyPricePoint,
  filterVisibleOffers,
  getOfferAgeHours,
  isOfferUsableForOptimization,
} from "../src/index.ts";

const NOW = new Date("2026-11-01T12:00:00+05:30");

function hoursAgo(h: number): string {
  return new Date(NOW.getTime() - h * 3_600_000).toISOString();
}

function makeDays(
  count: number,
  basePrice = 20000,
  lowAtIndex?: { idx: number; price: number },
): DailyPricePoint[] {
  const out: DailyPricePoint[] = [];
  for (let i = 0; i < count; i += 1) {
    const dayDate = new Date(NOW.getTime() - (count - 1 - i) * 86_400_000);
    const d = dayDate.toISOString().slice(0, 10);
    const price = lowAtIndex && lowAtIndex.idx === i ? lowAtIndex.price : basePrice + (i % 5) * 200;
    out.push({ d, min: price, minAny: price, n: 2 });
  }
  return out;
}

describe("@rig/pricing freshness boundaries", () => {
  it("enforces exact 36 h live and 96 h stale boundaries", () => {
    expect(classifyOfferFreshness(hoursAgo(0), NOW)).toBe("live");
    expect(classifyOfferFreshness(hoursAgo(35.999), NOW)).toBe("live");
    expect(classifyOfferFreshness(hoursAgo(36), NOW)).toBe("live");
    expect(classifyOfferFreshness(hoursAgo(36.001), NOW)).toBe("stale");
    expect(classifyOfferFreshness(hoursAgo(72), NOW)).toBe("stale");
    expect(classifyOfferFreshness(hoursAgo(96), NOW)).toBe("stale");
    expect(classifyOfferFreshness(hoursAgo(96.001), NOW)).toBe("hidden");
    expect(classifyOfferFreshness("invalid-date", NOW)).toBe("hidden");
    expect(getOfferAgeHours(new Date(NOW.getTime() + 60_000), NOW)).toBe(0);
  });

  it("filters hidden offers while preserving live/stale tags and checks optimizer eligibility", () => {
    const offers = [
      {
        retailerId: "primeabgb",
        priceInr: 18000,
        mrpInr: null,
        stock: "in_stock" as const,
        seenAt: hoursAgo(4),
        url: "https://a",
      },
      {
        retailerId: "mdcomputers",
        priceInr: 17500,
        mrpInr: null,
        stock: "in_stock" as const,
        seenAt: hoursAgo(50),
        url: "https://b",
      },
      {
        retailerId: "vedant",
        priceInr: 17000,
        mrpInr: null,
        stock: "in_stock" as const,
        seenAt: hoursAgo(120),
        url: "https://c",
      },
      {
        retailerId: "elitehubs",
        priceInr: 16500,
        mrpInr: null,
        stock: "out_of_stock" as const,
        seenAt: hoursAgo(2),
        url: "https://d",
      },
    ];
    const visible = filterVisibleOffers(offers, NOW);
    expect(visible.map((o) => [o.retailerId, o.freshness])).toEqual([
      ["primeabgb", "live"],
      ["mdcomputers", "stale"],
      ["elitehubs", "live"],
    ]);

    expect(isOfferUsableForOptimization(offers[0] as NonNullable<(typeof offers)[0]>, NOW)).toBe(
      true,
    );
    expect(isOfferUsableForOptimization(offers[1] as NonNullable<(typeof offers)[1]>, NOW)).toBe(
      false,
    );
    expect(isOfferUsableForOptimization(offers[2] as NonNullable<(typeof offers)[2]>, NOW)).toBe(
      false,
    );
    expect(isOfferUsableForOptimization(offers[3] as NonNullable<(typeof offers)[3]>, NOW)).toBe(
      false,
    );
  });
});

describe("@rig/pricing history stats & badge thresholds", () => {
  it("requires >= 30 days for 90-day low and >= 60 days for all-time low", () => {
    const stats29 = computePriceHistoryStats(makeDays(29, 20000), 19500);
    expect(stats29.historyDays).toBe(29);
    expect(stats29.low90).toBeNull();
    expect(stats29.allTimeLow).toBeNull();
    expect(stats29.badges).toEqual([]);

    const stats30 = computePriceHistoryStats(makeDays(30, 20000), 20000);
    expect(stats30.low90).toBe(20000);
    expect(stats30.allTimeLow).toBeNull();
    expect(stats30.isLow90d).toBe(true);
    expect(stats30.isAllTimeLow).toBe(false);
    expect(stats30.badges).toEqual(["low_90d"]);

    const stats59 = computePriceHistoryStats(makeDays(59, 20000), 19999);
    expect(stats59.low90).toBe(20000);
    expect(stats59.allTimeLow).toBeNull();
    expect(stats59.badges).toEqual(["low_90d"]);

    const stats60 = computePriceHistoryStats(makeDays(60, 20000), 20000);
    expect(stats60.low90).toBe(20000);
    expect(stats60.allTimeLow).toBe(20000);
    expect(stats60.isAllTimeLow).toBe(true);
    expect(stats60.badges).toEqual(["all_time_low"]);
  });

  it("distinguishes 90-day low from older all-time low and handles null current price", () => {
    // Day 5 (older than 90d window in a 120d series) had ₹17,000; last 90d min is ₹19,000
    const days = makeDays(120, 19000, { idx: 5, price: 17000 });
    const statsAt19k = computePriceHistoryStats(days, 19000);
    expect(statsAt19k.allTimeLow).toBe(17000);
    expect(statsAt19k.low90).toBe(19000);
    expect(statsAt19k.isAllTimeLow).toBe(false);
    expect(statsAt19k.isLow90d).toBe(true);
    expect(statsAt19k.badges).toEqual(["low_90d"]);

    const statsNone = computePriceHistoryStats(days, null);
    expect(statsNone.badges).toEqual([]);
  });
});
