import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type BuildV1, PART_CATEGORIES } from "@rig/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  checkCandidate,
  createEmptyResolvedBuild,
  deserializeConstraint,
  evaluateBuild,
  filterCompatibleParts,
  resolveBuild,
  serializeConstraint,
} from "../src/index.ts";
import { getAllByCategory, getPart, loadCatalogMap, makeCleanMidrangeBuild } from "./helpers.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENGINE_SRC_DIR = join(__dirname, "../src");

function listTsFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) listTsFiles(full, acc);
    else if (full.endsWith(".ts")) acc.push(full);
  }
  return acc;
}

describe("@rig/engine purity, contracts, soundness & performance", () => {
  it("enforces pure import boundaries (zero db, next, react, or DOM coupling)", () => {
    const forbidden = [
      /@rig\/db/,
      /["']next(\/|["'])/,
      /["']react(\/|["'])/,
      /["']drizzle-orm/,
      /["']pg["']/,
      /\bwindow\./,
      /\bdocument\./,
    ];
    for (const file of listTsFiles(ENGINE_SRC_DIR)) {
      const content = readFileSync(file, "utf8");
      for (const pat of forbidden) {
        expect(pat.test(content), `${file} matched forbidden pattern ${pat}`).toBe(false);
      }
    }
  });

  it("evaluates an empty build cleanly", () => {
    const res = evaluateBuild(createEmptyResolvedBuild());
    expect(res.status).toBe("empty");
    expect(res.issues).toEqual([]);
    expect(res.power.dcPeakW).toBe(0);
    expect(res.unverifiedCount).toBe(0);
  });

  it("resolves BuildV1 against catalog map cleanly and drops mismatched/unknown IDs", () => {
    const buildV1: BuildV1 = {
      v: 1,
      items: {
        cpu: "cpu-amd-r5-7600",
        gpu: "unknown-gpu-id",
        motherboard: "cpu-amd-r5-7600", // wrong category
        memory: [{ id: "ram-gskill-flare-32g-2x16-ddr5-6000-cl30", qty: 1 }],
        storage: [{ id: "ssd-wd-sn580-1tb", qty: 1 }],
        monitor: [{ id: "mon-lg-27gr75q", qty: 1 }],
      },
    };
    const resolved = resolveBuild(buildV1, loadCatalogMap());
    expect(resolved.cpu?.id).toBe("cpu-amd-r5-7600");
    expect(resolved.gpu).toBeUndefined();
    expect(resolved.motherboard).toBeUndefined();
    expect(resolved.memory.length).toBe(1);
    expect(resolved.storage.length).toBe(1);
    expect(resolved.monitor.length).toBe(1);
  });

  it("serializes and deserializes Fix constraints round-trip", () => {
    const c = { field: "length_mm", op: "lte" as const, value: 160 };
    const encoded = serializeConstraint(c);
    expect(deserializeConstraint(encoded)).toEqual(c);
    expect(deserializeConstraint("invalid")).toBeNull();
    expect(deserializeConstraint("a:badop:1")).toBeNull();
    expect(deserializeConstraint("a:eq:{badjson")).toBeNull();
  });

  it("checkCandidate & filterCompatibleParts preserve order and classify incompatible/unverified/compatible", () => {
    const build = makeCleanMidrangeBuild();
    build.case = getPart("case-antec-nx292", "case"); // 160mm PSU limit
    build.psu = undefined;

    const psus = getAllByCategory("psu");
    const verdicts = filterCompatibleParts(build, "psu", psus);
    expect(verdicts.map((v) => v.part.id)).toEqual(psus.map((p) => p.id));

    const hx1000 = verdicts.find((v) => v.part.id === "psu-corsair-hx1000i-atx31");
    expect(hx1000?.verdict).toBe("incompatible");

    const vs500l = verdicts.find((v) => v.part.id === "psu-ant-esports-vs500l");
    expect(vs500l?.verdict).toBe("unverified");

    const pn750 = verdicts.find((v) => v.part.id === "psu-deepcool-pn750m");
    expect(pn750?.verdict).toBe("compatible");

    expect(checkCandidate(build, "psu", getPart("psu-deepcool-pn750m", "psu")).verdict).toBe(
      "compatible",
    );
  });

  it("fast-check soundness: adding any candidate marked compatible introduces 0 new primary errors", () => {
    const catalog = loadCatalogMap();
    const cpus = getAllByCategory("cpu");
    const mobos = getAllByCategory("motherboard");
    const cases = getAllByCategory("case");
    const gpus = getAllByCategory("gpu");
    const psus = getAllByCategory("psu");

    fc.assert(
      fc.property(
        fc.option(fc.constantFrom(...cpus), { nil: undefined }),
        fc.option(fc.constantFrom(...mobos), { nil: undefined }),
        fc.option(fc.constantFrom(...cases), { nil: undefined }),
        fc.option(fc.constantFrom(...gpus), { nil: undefined }),
        fc.constantFrom(...PART_CATEGORIES),
        (cpu, motherboard, pcCase, gpu, targetCat) => {
          const base = createEmptyResolvedBuild();
          base.cpu = cpu;
          base.motherboard = motherboard;
          base.case = pcCase;
          base.gpu = gpu;
          if (targetCat !== "psu") base.psu = psus[5];

          const baseErrors = new Set(
            evaluateBuild(base)
              .issues.filter((i) => i.severity === "error" && i.ruleClass === "primary")
              .map((i) => `${i.ruleId}:${i.title}`),
          );

          const candidates = [...catalog.values()].filter((p) => p.category === targetCat);
          const results = filterCompatibleParts(base, targetCat, candidates);

          for (const res of results) {
            if (res.verdict !== "compatible") continue;
            const next = {
              ...base,
              memory: [...base.memory],
              storage: [...base.storage],
              monitor: [...base.monitor],
            };
            if (targetCat === "memory") next.memory.push({ part: res.part as never, qty: 1 });
            else if (targetCat === "storage")
              next.storage.push({ part: res.part as never, qty: 1 });
            else if (targetCat === "monitor")
              next.monitor.push({ part: res.part as never, qty: 1 });
            else (next as Record<string, unknown>)[targetCat] = res.part;

            const nextPrimaryErrors = evaluateBuild(next).issues.filter(
              (i) => i.severity === "error" && i.ruleClass === "primary",
            );
            for (const err of nextPrimaryErrors) {
              expect(
                baseErrors.has(`${err.ruleId}:${err.title}`),
                `Candidate ${res.part.id} marked compatible introduced primary error ${err.ruleId}: ${err.title}`,
              ).toBe(true);
            }
          }
        },
      ),
      { numRuns: 40, seed: 2026 },
    );
  });

  it("performance: filterCompatibleParts over 500 candidates completes in < 10 ms median", () => {
    const build = makeCleanMidrangeBuild();
    build.gpu = undefined;
    const baseGpus = getAllByCategory("gpu");
    const firstGpu = baseGpus[0];
    if (!firstGpu) throw new Error("Expected GPUs in catalog");
    const candidates500 = Array.from(
      { length: 500 },
      (_, i) => baseGpus[i % baseGpus.length] ?? firstGpu,
    );

    // Warm up JIT
    filterCompatibleParts(build, "gpu", candidates500);

    const timings: number[] = [];
    for (let run = 0; run < 9; run += 1) {
      const t0 = performance.now();
      const out = filterCompatibleParts(build, "gpu", candidates500);
      timings.push(performance.now() - t0);
      expect(out.length).toBe(500);
    }
    timings.sort((a, b) => a - b);
    const median = timings[Math.floor(timings.length / 2)] ?? Number.POSITIVE_INFINITY;
    expect(median).toBeLessThan(10);
  });
});
