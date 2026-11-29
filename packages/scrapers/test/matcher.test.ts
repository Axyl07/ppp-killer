import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CatalogMatcher,
  evaluateGoldenMatches,
  loadCuratedCatalog,
  REPO_ROOT,
} from "../src/index.ts";

describe("@rig/scrapers CatalogMatcher & golden evaluation", () => {
  it("enforces stage precedence: Exclude > Override > MPN > Fingerprint", () => {
    const catalog = loadCuratedCatalog();
    const matcher = new CatalogMatcher(catalog, {
      "primeabgb:OVR-1": "cpu-amd-r5-7600",
      "primeabgb:OVR-REJ": "reject",
    });

    // Exclude beats everything
    const combo = matcher.match("primeabgb", {
      retailerSku: "OVR-1",
      url: "https://www.primeabgb.com/combo",
      title: "AMD Ryzen 5 7600 + Motherboard Combo Deal",
      mpn: "100-100001015BOX",
      stock: "in_stock",
      categoryHint: "cpu",
    });
    expect(combo.status).toBe("excluded");
    expect(combo.stage).toBe("exclude");

    // Override confirmed
    const ovr = matcher.match("primeabgb", {
      retailerSku: "OVR-1",
      url: "https://www.primeabgb.com/r5",
      title: "Custom Store Label Processor",
      stock: "in_stock",
      categoryHint: "cpu",
    });
    expect(ovr.status).toBe("confirmed");
    expect(ovr.partId).toBe("cpu-amd-r5-7600");

    // Override reject
    const rej = matcher.match("primeabgb", {
      retailerSku: "OVR-REJ",
      url: "https://www.primeabgb.com/rej",
      title: "AMD Ryzen 5 7600 Desktop Processor",
      stock: "in_stock",
      categoryHint: "cpu",
    });
    expect(rej.status).toBe("rejected");
    expect(rej.partId).toBeNull();
  });

  it("never auto-matches when top two candidates are within 0.03 ambiguity margin", () => {
    const catalog = loadCuratedCatalog();
    const baseCpu = catalog.find((p) => p.id === "cpu-amd-r5-7600");
    expect(baseCpu).toBeDefined();
    if (!baseCpu) return;

    // Duplicate part with slightly different id to force exact tie
    const twin = { ...baseCpu, id: "cpu-amd-r5-7600-twin", mpns: [] };
    const matcher = new CatalogMatcher([baseCpu, twin]);
    const res = matcher.match("mdcomputers", {
      retailerSku: "TIE-1",
      url: "https://mdcomputers.in/tie",
      title: "AMD Ryzen 5 7600 Desktop Processor",
      stock: "in_stock",
      categoryHint: "cpu",
    });
    expect(res.status).toBe("pending");
  });

  it("enforces RAM module count (1x32 vs 2x16, 1x16 vs 2x8) and CAS latency (CL36 vs CL30) hard gates", () => {
    const catalog = loadCuratedCatalog();
    const matcher = new CatalogMatcher(catalog);

    const cases = [
      "G.Skill Flare X5 32GB (1x32GB) DDR5-6000 CL30",
      "G.Skill Ripjaws V 16GB (1x16GB) DDR4-3200 CL16",
      "Corsair Vengeance 32GB (1x32GB) DDR5 6000MHz CL30",
      "G.Skill Flare X5 32GB (2x16GB) DDR5-6000 CL36",
    ];
    for (const title of cases) {
      const res = matcher.match("primeabgb", {
        retailerSku: `RAM-HG-${title.slice(0, 10)}`,
        url: "https://www.primeabgb.com/ram-neg",
        title,
        stock: "in_stock",
        categoryHint: "memory",
      });
      expect(
        res.status,
        `Expected unmatched for "${title}", got ${res.status} (${res.partId})`,
      ).toBe("unmatched");
    }
  });

  it("golden match set (>= 300 rows) meets precision >= 0.99, recall >= 0.75, 0 hard-gate violations", () => {
    const goldenPath = join(REPO_ROOT, "packages/scrapers/test/golden/matches.jsonl");
    const report = evaluateGoldenMatches(goldenPath);

    expect(report.total).toBeGreaterThanOrEqual(300);
    expect(report.hardGateViolations, report.failures.join("\n")).toBe(0);
    expect(report.precision, report.failures.join("\n")).toBeGreaterThanOrEqual(0.99);
    expect(report.recall, report.failures.join("\n")).toBeGreaterThanOrEqual(0.75);
  });
});
