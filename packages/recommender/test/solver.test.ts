import { readFileSync } from "node:fs";
import { join } from "node:path";
import { evaluateBuild, resolveBuild } from "@rig/engine";
import {
  type CatalogPart,
  CatalogPartSchema,
  PART_CATEGORIES,
  type PartCategory,
} from "@rig/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type RecommenderPart,
  type RecommenderSnapshot,
  solve,
  WORKLOAD_PROFILES,
  WORKLOADS,
  type Workload,
} from "../src/index.ts";

const ROOT = join(import.meta.dirname, "../../..");
const SNAPSHOT_NOW = "2026-11-01T12:00:00+05:30";

function loadFixtureSnapshot(): RecommenderSnapshot {
  const seedPrices = JSON.parse(
    readFileSync(join(ROOT, "data/seed-prices.json"), "utf8"),
  ) as Record<string, number>;

  const parts: RecommenderPart[] = [];
  for (const cat of PART_CATEGORIES) {
    const rawArr = JSON.parse(
      readFileSync(join(ROOT, `data/catalog/${cat}.json`), "utf8"),
    ) as unknown[];
    for (const raw of rawArr) {
      const part = CatalogPartSchema.parse(raw);
      const priceInr = seedPrices[part.id] ?? 10_000;
      const offer = {
        retailerId: "primeabgb",
        priceInr,
        stock: "in_stock" as const,
        seenAt: SNAPSHOT_NOW,
      };
      parts.push({
        ...part,
        best: offer,
        offers: [offer],
      });
    }
  }
  return { generatedAt: SNAPSHOT_NOW, parts };
}

const FULL_SNAPSHOT = loadFixtureSnapshot();
const PART_MAP = new Map<string, CatalogPart>(FULL_SNAPSHOT.parts.map((p) => [p.id, p]));

const DEFAULT_OPTS = {
  monitor: false,
  ups: false,
  compact: false,
  wifi: false,
  cpuVendor: "any" as const,
};

describe("@rig/recommender deterministic solver", () => {
  it("passes the 7 workloads x 8 budgets matrix with 0 errors and 0 primary unverified", () => {
    const budgets = [45_000, 60_000, 80_000, 100_000, 120_000, 150_000, 200_000, 300_000];

    for (const workload of WORKLOADS) {
      const profile = WORKLOAD_PROFILES[workload];
      for (const budgetInr of budgets) {
        const res = solve({ budgetInr, workload, options: DEFAULT_OPTS }, FULL_SNAPSHOT);
        if (res.status === "ok") {
          expect(res.totalInr).toBeLessThanOrEqual(budgetInr);
          expect(res.explanations.length).toBeGreaterThanOrEqual(3);

          const resolved = resolveBuild(res.build, PART_MAP);
          const evaluation = evaluateBuild(resolved);
          expect(evaluation.issues.filter((i) => i.severity === "error")).toEqual([]);
          expect(
            evaluation.issues.filter(
              (i) => i.ruleClass === "primary" && i.severity === "unverified",
            ),
          ).toEqual([]);

          if (profile.minVramGb > 0) {
            expect(resolved.gpu?.specs.vram_gb ?? 0).toBeGreaterThanOrEqual(profile.minVramGb);
          }
          if (profile.nvidiaMode === "required") {
            expect(resolved.gpu?.specs.vendor).toBe("nvidia");
          }
          if (workload === "office" && budgetInr < 60_000) {
            expect(resolved.gpu).toBeUndefined();
          }

          const ramGb = resolved.memory.reduce(
            (sum, m) => sum + (m.part.specs.modules ?? 0) * (m.part.specs.module_gb ?? 0) * m.qty,
            0,
          );
          expect(ramGb).toBeGreaterThanOrEqual(profile.minRamGb);
          expect(ramGb).toBeLessThanOrEqual(profile.maxRamGb);

          const storageGb = resolved.storage.reduce(
            (sum, s) => sum + (s.part.specs.capacity_gb ?? 0) * s.qty,
            0,
          );
          expect(storageGb).toBeGreaterThanOrEqual(profile.minStorageGb);

          // Multi-slot arrays must never emit duplicate part IDs
          expect(new Set(res.build.items.memory.map((m) => m.id)).size).toBe(
            res.build.items.memory.length,
          );
          expect(new Set(res.build.items.storage.map((s) => s.id)).size).toBe(
            res.build.items.storage.length,
          );
          expect(new Set(res.build.items.monitor.map((m) => m.id)).size).toBe(
            res.build.items.monitor.length,
          );
        } else {
          expect(res.minimumBudgetInr).toBeGreaterThan(budgetInr);
          expect(res.closestBuild).toBeDefined();
          if (res.closestBuild) {
            const resolved = resolveBuild(res.closestBuild, PART_MAP);
            const evaluation = evaluateBuild(resolved);
            expect(evaluation.issues.filter((i) => i.severity === "error")).toEqual([]);
            expect(
              evaluation.issues.filter(
                (i) => i.ruleClass === "primary" && i.severity === "unverified",
              ),
            ).toEqual([]);
          }
        }
      }
    }
  });

  it("matches brute-force oracle optimal core pair on a 40-part micro-catalog", () => {
    const keepCounts: Record<PartCategory, number> = {
      cpu: 5,
      gpu: 6,
      motherboard: 5,
      memory: 4,
      storage: 4,
      case: 4,
      psu: 4,
      cpu_cooler: 4,
      ups: 2,
      monitor: 2,
    };

    const microParts: RecommenderPart[] = [];
    for (const cat of PART_CATEGORIES) {
      const ofCat = FULL_SNAPSHOT.parts.filter((p) => p.category === cat).slice(0, keepCounts[cat]);
      microParts.push(...ofCat);
    }
    expect(microParts.length).toBe(40);
    const microSnapshot: RecommenderSnapshot = {
      generatedAt: SNAPSHOT_NOW,
      parts: microParts,
    };
    const microPrice = new Map(microParts.map((p) => [p.id, p.offers[0]?.priceInr ?? 0]));

    const budgets = [65_000, 95_000, 140_000];
    const testWorkloads: Workload[] = ["gaming_1080p", "gaming_1440p", "video_editing"];

    for (const workload of testWorkloads) {
      const profile = WORKLOAD_PROFILES[workload];
      for (const budgetInr of budgets) {
        const solverRes = solve({ budgetInr, workload, options: DEFAULT_OPTS }, microSnapshot);

        // Brute-force enumerate every CPU x GPU pair and check minimum valid platform cost
        let oracleBestCore = -1;
        const cpus = microParts.filter((p) => p.category === "cpu");
        const gpus = microParts.filter((p) => p.category === "gpu");
        const mobos = microParts.filter((p) => p.category === "motherboard");
        const rams = microParts.filter((p) => p.category === "memory");
        const storages = microParts.filter((p) => p.category === "storage");
        const cases = microParts.filter((p) => p.category === "case");
        const psus = microParts.filter((p) => p.category === "psu");
        const coolers = microParts.filter((p) => p.category === "cpu_cooler");

        for (const cpu of cpus) {
          if (cpu.category !== "cpu") continue;
          const cpuVal = cpu.perf?.indices?.[profile.cpuMetric];
          if (!cpuVal) continue;

          for (const gpu of gpus) {
            if (gpu.category !== "gpu") continue;
            if ((gpu.specs.vram_gb ?? 0) < profile.minVramGb) continue;
            const rawGpu = gpu.perf?.indices?.[profile.gpuMetric ?? "raster_1080"];
            if (!rawGpu) continue;
            const gpuVal =
              profile.nvidiaMode === "preferred" && gpu.specs.vendor !== "nvidia"
                ? rawGpu * 0.85
                : rawGpu;
            const coreScore = profile.weights.gpu * gpuVal + profile.weights.cpu * cpuVal;
            if (coreScore <= oracleBestCore) continue;

            // Check if ANY valid platform fits in budget
            let pairFits = false;
            for (const mobo of mobos) {
              if (mobo.category !== "motherboard" || mobo.specs.socket !== cpu.specs.socket)
                continue;
              const matchingRams = rams.filter(
                (r) =>
                  r.category === "memory" &&
                  r.specs.type === mobo.specs.memory_type &&
                  (r.specs.modules ?? 0) * (r.specs.module_gb ?? 0) >= profile.minRamGb &&
                  (r.specs.modules ?? 0) * (r.specs.module_gb ?? 0) <= profile.maxRamGb,
              );
              const dualRams = matchingRams.filter(
                (r) => r.category === "memory" && r.specs.modules === 2,
              );
              const oracleRams = dualRams.length > 0 ? dualRams : matchingRams;
              for (const ram of oracleRams) {
                if (ram.category !== "memory") continue;
                for (const st of storages) {
                  if (
                    st.category !== "storage" ||
                    st.specs.interface !== "nvme" ||
                    (st.specs.capacity_gb ?? 0) < profile.minStorageGb
                  ) {
                    continue;
                  }
                  const needCooler = !(cpu.specs.bundled_cooler && (cpu.specs.peak_w ?? 120) <= 90);
                  const clrOptions = needCooler
                    ? coolers.filter(
                        (c) =>
                          c.category === "cpu_cooler" &&
                          (c.specs.rated_tdp_w ?? 0) >= (cpu.specs.peak_w ?? 120),
                      )
                    : [undefined];
                  for (const clr of clrOptions) {
                    for (const c of cases) {
                      if (c.category !== "case") continue;
                      for (const psu of psus) {
                        if (psu.category !== "psu") continue;
                        if (psu.specs.efficiency === "none" || psu.specs.efficiency === "white") {
                          continue;
                        }
                        if (
                          (gpu.specs.tbp_w ?? 0) >= 300 &&
                          psu.specs.atx_version !== "3.0" &&
                          psu.specs.atx_version !== "3.1"
                        ) {
                          continue;
                        }
                        const cost =
                          (microPrice.get(cpu.id) ?? 0) +
                          (microPrice.get(gpu.id) ?? 0) +
                          (microPrice.get(mobo.id) ?? 0) +
                          (microPrice.get(ram.id) ?? 0) +
                          (microPrice.get(st.id) ?? 0) +
                          (clr ? (microPrice.get(clr.id) ?? 0) : 0) +
                          (microPrice.get(c.id) ?? 0) +
                          (microPrice.get(psu.id) ?? 0);
                        if (cost > budgetInr) continue;
                        const resolved = {
                          cpu,
                          gpu,
                          motherboard: mobo,
                          memory: [{ part: ram, qty: 1 }],
                          storage: [{ part: st, qty: 1 }],
                          cpu_cooler: clr?.category === "cpu_cooler" ? clr : undefined,
                          case: c,
                          psu,
                          monitor: [],
                        };
                        const ev = evaluateBuild(resolved);
                        if ((psu.specs.wattage_w ?? 0) < ev.power.recommendedPsuW) continue;
                        const clean = ev.issues.every(
                          (i) =>
                            i.severity !== "error" &&
                            !(i.ruleClass === "primary" && i.severity === "unverified"),
                        );
                        if (clean) {
                          pairFits = true;
                          break;
                        }
                      }
                      if (pairFits) break;
                    }
                    if (pairFits) break;
                  }
                  if (pairFits) break;
                }
                if (pairFits) break;
              }
              if (pairFits) break;
            }
            if (pairFits) {
              oracleBestCore = coreScore;
            }
          }
        }

        if (oracleBestCore < 0) {
          expect(solverRes.status).toBe("infeasible");
        } else {
          expect(solverRes.status).toBe("ok");
          if (solverRes.status === "ok") {
            expect(solverRes.coreScore).toBeCloseTo(oracleBestCore, 1);
          }
        }
      }
    }
  });

  it("is byte-for-byte deterministic across repeated invocations", () => {
    const input = {
      budgetInr: 120_000,
      workload: "gaming_1440p" as const,
      options: { monitor: true, ups: true, compact: false, wifi: true, cpuVendor: "amd" as const },
    };
    const r1 = JSON.stringify(solve(input, FULL_SNAPSHOT));
    const r2 = JSON.stringify(solve(input, FULL_SNAPSHOT));
    expect(r1).toBe(r2);
  });

  it("satisfies budget monotonicity property (coreScore non-decreasing in budget)", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...WORKLOADS),
        fc.integer({ min: 45_000, max: 250_000 }),
        fc.integer({ min: 1_000, max: 100_000 }),
        (workload, b1, delta) => {
          const b2 = b1 + delta;
          const r1 = solve({ budgetInr: b1, workload, options: DEFAULT_OPTS }, FULL_SNAPSHOT);
          const r2 = solve({ budgetInr: b2, workload, options: DEFAULT_OPTS }, FULL_SNAPSHOT);
          if (r1.status === "ok") {
            expect(r2.status).toBe("ok");
            if (r2.status === "ok") {
              expect(r2.coreScore).toBeGreaterThanOrEqual(r1.coreScore - 1e-6);
            }
          }
        },
      ),
      { numRuns: 35 },
    );
  });

  it("solves in under 150 ms per call on the 150-part catalog", () => {
    for (const workload of WORKLOADS) {
      const t0 = performance.now();
      const res = solve({ budgetInr: 150_000, workload, options: DEFAULT_OPTS }, FULL_SNAPSHOT);
      const elapsed = performance.now() - t0;
      expect(res.status).toBe("ok");
      expect(elapsed).toBeLessThan(150);
    }
  });

  it("supports monitor, ups, compact, wifi, cpuVendor options and scratch drive for video editing", () => {
    // Monitor classes + UPS + Wi-Fi + Compact + AMD/Intel
    const res1080 = solve(
      {
        budgetInr: 120_000,
        workload: "gaming_1080p",
        options: { monitor: true, ups: true, compact: true, wifi: true, cpuVendor: "amd" },
      },
      FULL_SNAPSHOT,
    );
    expect(res1080.status).toBe("ok");
    if (res1080.status === "ok") {
      expect(res1080.build.items.monitor.length).toBe(1);
      expect(res1080.build.items.ups).toBeDefined();
      const resolved = resolveBuild(res1080.build, PART_MAP);
      expect(resolved.cpu?.brandId).toBe("amd");
      expect(resolved.motherboard?.specs.wifi).toBe(true);
      expect(["mATX", "Mini-ITX"]).toContain(resolved.motherboard?.specs.form_factor);
    }

    // 4K gaming + monitor + UPS (pure sine preferred for >= 750W PSU)
    const res4k = solve(
      {
        budgetInr: 280_000,
        workload: "gaming_4k",
        options: { monitor: true, ups: true, compact: false, wifi: false, cpuVendor: "any" },
      },
      FULL_SNAPSHOT,
    );
    expect(res4k.status).toBe("ok");
    if (res4k.status === "ok") {
      const resolved = resolveBuild(res4k.build, PART_MAP);
      expect(resolved.monitor[0]?.part.specs.resolution).toBe("4k");
      expect(resolved.ups?.specs.waveform).toBe("pure_sine");
    }

    // Video editing >= 1L with Intel vendor + creator monitor + scratch drive
    const resVideo = solve(
      {
        budgetInr: 160_000,
        workload: "video_editing",
        options: { monitor: true, ups: false, compact: false, wifi: true, cpuVendor: "intel" },
      },
      FULL_SNAPSHOT,
    );
    expect(resVideo.status).toBe("ok");
    if (resVideo.status === "ok") {
      const resolved = resolveBuild(resVideo.build, PART_MAP);
      expect(resolved.cpu?.brandId).toBe("intel");
      const totalDrives = resVideo.build.items.storage.reduce((sum, s) => sum + s.qty, 0);
      expect(totalDrives).toBeGreaterThanOrEqual(2);
      expect(new Set(resVideo.build.items.storage.map((s) => s.id)).size).toBe(
        resVideo.build.items.storage.length,
      );
      expect(resolved.monitor[0]?.part.specs.panel).toBe("ips");
    }

    // Video editing at ₹1.8L & ₹2.5L with default wifi:true must coalesce duplicate storage IDs
    for (const budgetInr of [180_000, 250_000]) {
      const resVe = solve(
        {
          budgetInr,
          workload: "video_editing",
          options: { monitor: false, ups: false, compact: false, wifi: true, cpuVendor: "any" },
        },
        FULL_SNAPSHOT,
      );
      expect(resVe.status).toBe("ok");
      if (resVe.status === "ok") {
        const storageIds = resVe.build.items.storage.map((s) => s.id);
        expect(new Set(storageIds).size).toBe(storageIds.length);
        const totalDrives = resVe.build.items.storage.reduce((sum, s) => sum + s.qty, 0);
        expect(totalDrives).toBeGreaterThanOrEqual(2);
      }
    }

    // Office monitor + below 60k no dGPU
    const resOffice = solve(
      {
        budgetInr: 55_000,
        workload: "office",
        options: { monitor: true, ups: false, compact: false, wifi: false, cpuVendor: "any" },
      },
      FULL_SNAPSHOT,
    );
    expect(resOffice.status).toBe("ok");
    if (resOffice.status === "ok") {
      expect(resOffice.build.items.gpu).toBeUndefined();
      expect(resOffice.build.items.monitor.length).toBe(1);
    }
  });

  it("handles infeasible monitor, empty catalog, and excludes suspect/stale/OOS offers", () => {
    const noMonitorSnap: RecommenderSnapshot = {
      generatedAt: SNAPSHOT_NOW,
      parts: FULL_SNAPSHOT.parts.filter((p) => p.category !== "monitor"),
    };
    const resNoMon = solve(
      {
        budgetInr: 150_000,
        workload: "gaming_1440p",
        options: { ...DEFAULT_OPTS, monitor: true },
      },
      noMonitorSnap,
    );
    expect(resNoMon.status).toBe("infeasible");
    if (resNoMon.status === "infeasible") {
      expect(resNoMon.minimumBudgetInr).toBe(0);
    }

    const emptyRes = solve(
      { budgetInr: 100_000, workload: "gaming_1080p", options: DEFAULT_OPTS },
      { generatedAt: SNAPSHOT_NOW, parts: [] },
    );
    expect(emptyRes.status).toBe("infeasible");

    // Mark all GPUs as suspect or out_of_stock -> infeasible for gaming_1080p
    const badOffersSnap: RecommenderSnapshot = {
      generatedAt: SNAPSHOT_NOW,
      parts: FULL_SNAPSHOT.parts.map((p) => {
        if (p.category !== "gpu") return p;
        const baseOffer = p.offers[0];
        if (!baseOffer) return p;
        return {
          ...p,
          offers: [
            { ...baseOffer, priceFlag: "suspect" },
            { ...baseOffer, stock: "out_of_stock" as const },
          ],
        };
      }),
    };
    const resBad = solve(
      { budgetInr: 150_000, workload: "gaming_1080p", options: DEFAULT_OPTS },
      badOffersSnap,
    );
    expect(resBad.status).toBe("infeasible");

    // Infeasible UPS when catalog has no UPS
    const noUpsSnap: RecommenderSnapshot = {
      generatedAt: SNAPSHOT_NOW,
      parts: FULL_SNAPSHOT.parts.filter((p) => p.category !== "ups"),
    };
    const resNoUps = solve(
      { budgetInr: 150_000, workload: "gaming_1080p", options: { ...DEFAULT_OPTS, ups: true } },
      noUpsSnap,
    );
    expect(resNoUps.status).toBe("infeasible");

    // Infeasible when no storage or no PSU or no case exists (or no cooler for non-bundled CPUs)
    for (const removedCat of ["storage", "psu", "case"] as const) {
      const snap: RecommenderSnapshot = {
        generatedAt: SNAPSHOT_NOW,
        parts: FULL_SNAPSHOT.parts.filter((p) => p.category !== removedCat),
      };
      const res = solve({ budgetInr: 250_000, workload: "gaming_4k", options: DEFAULT_OPTS }, snap);
      expect(res.status).toBe("infeasible");
    }
    const noCoolerSnap: RecommenderSnapshot = {
      generatedAt: SNAPSHOT_NOW,
      parts: FULL_SNAPSHOT.parts.filter(
        (p) =>
          p.category !== "cpu_cooler" && !(p.category === "cpu" && p.specs.bundled_cooler === true),
      ),
    };
    expect(
      solve({ budgetInr: 250_000, workload: "gaming_4k", options: DEFAULT_OPTS }, noCoolerSnap)
        .status,
    ).toBe("infeasible");

    // Stepped-sine fallback when pure_sine UPS unavailable on >=750W build
    const steppedOnlyUpsSnap: RecommenderSnapshot = {
      generatedAt: SNAPSHOT_NOW,
      parts: FULL_SNAPSHOT.parts.filter(
        (p) => p.category !== "ups" || p.specs.waveform !== "pure_sine",
      ),
    };
    const resSteppedUps = solve(
      { budgetInr: 250_000, workload: "gaming_4k", options: { ...DEFAULT_OPTS, ups: true } },
      steppedOnlyUpsSnap,
    );
    expect(resSteppedUps.status).toBe("ok");
    if (resSteppedUps.status === "ok") {
      const resolved = resolveBuild(resSteppedUps.build, PART_MAP);
      expect(resolved.ups?.specs.waveform).toBe("stepped_sine");
    }

    // Identical GPU score + identical price exercises deterministic lexicographic tie-breaking
    const tieSnap: RecommenderSnapshot = {
      generatedAt: SNAPSHOT_NOW,
      parts: FULL_SNAPSHOT.parts.map((p) => {
        if (
          p.id === "gpu-zotac-rtx-4060-twin-edge-8g" ||
          p.id === "gpu-msi-rtx-4060-ventus-2x-8g"
        ) {
          return {
            ...p,
            offers: [
              {
                retailerId: "primeabgb",
                priceInr: 25_000,
                stock: "in_stock",
                seenAt: SNAPSHOT_NOW,
              },
            ],
          };
        }
        return p;
      }),
    };
    const tieRes = solve(
      { budgetInr: 72_000, workload: "gaming_1080p", options: DEFAULT_OPTS },
      tieSnap,
    );
    expect(tieRes.status).toBe("ok");
  });

  it("enforces pure package import boundary (no db, next, or DOM imports)", () => {
    for (const file of ["index.ts", "profiles.ts", "solver.ts", "types.ts", "featured.ts"]) {
      const src = readFileSync(join(ROOT, "packages/recommender/src", file), "utf8");
      expect(src).not.toMatch(/from\s+["']@rig\/db/);
      expect(src).not.toMatch(/from\s+["']next\//);
      expect(src).not.toMatch(/\bwindow\.|\bdocument\./);
    }
  });
});
