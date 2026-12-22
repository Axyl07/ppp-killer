import { describe, expect, it } from "vitest";
import {
  computePowerSummary,
  computeUpsSummary,
  createEmptyResolvedBuild,
  evaluateBuild,
  filterCompatibleParts,
} from "../src/index.ts";
import { getAllByCategory, getPart, makeCleanMidrangeBuild } from "./helpers.ts";

describe("Exhaustive per-rule atomic verification matrix (C01-U05)", () => {
  const socketPairs: Array<[string, string, boolean]> = [
    ["cpu-amd-r5-5600", "mobo-msi-b550m-pro-vdh-wifi", true],
    ["cpu-amd-r5-7600", "mobo-msi-pro-b650m-a-wifi", true],
    ["cpu-intel-i5-14400f", "mobo-gigabyte-b760m-ds3h-ax-ddr5", true],
    ["cpu-intel-ultra-7-265k", "mobo-msi-pro-z890-p-wifi", true],
    ["cpu-amd-r5-5600", "mobo-msi-pro-b650m-a-wifi", false],
    ["cpu-amd-r5-7600", "mobo-msi-b550m-pro-vdh-wifi", false],
    ["cpu-intel-i5-14400f", "mobo-msi-pro-z890-p-wifi", false],
    ["cpu-intel-ultra-7-265k", "mobo-msi-z790-gaming-plus-wifi", false],
  ];

  for (const [cpuId, moboId, shouldPass] of socketPairs) {
    it(`C01 matrix: ${cpuId} + ${moboId} -> ${shouldPass ? "pass" : "error"}`, () => {
      const b = createEmptyResolvedBuild();
      b.cpu = getPart(cpuId, "cpu");
      b.motherboard = getPart(moboId, "motherboard");
      const c01 = evaluateBuild(b).issues.find((i) => i.ruleId === "C01");
      if (shouldPass) expect(c01).toBeUndefined();
      else expect(c01?.severity).toBe("error");
    });
  }

  const formFactorPairs: Array<[string, string, boolean]> = [
    ["mobo-msi-b650-gaming-plus-wifi", "case-lianli-lancool-216", true],
    ["mobo-msi-pro-b650m-a-wifi", "case-deepcool-ch370", true],
    ["mobo-asrock-b650i-lightning-wifi", "case-cm-nr200p", true],
    ["mobo-msi-b650-gaming-plus-wifi", "case-deepcool-ch370", false],
    ["mobo-msi-pro-b650m-a-wifi", "case-cm-nr200p", false],
    ["mobo-msi-b650-gaming-plus-wifi", "case-cm-nr200p", false],
  ];

  for (const [moboId, caseId, shouldPass] of formFactorPairs) {
    it(`F01 matrix: ${moboId} in ${caseId} -> ${shouldPass ? "pass" : "error"}`, () => {
      const b = createEmptyResolvedBuild();
      b.motherboard = getPart(moboId, "motherboard");
      b.case = getPart(caseId, "case");
      const f01 = evaluateBuild(b).issues.find((i) => i.ruleId === "F01");
      if (shouldPass) expect(f01).toBeUndefined();
      else expect(f01?.severity).toBe("error");
    });
  }

  const psuLengthCases: Array<[string, string, "ok" | "error" | "info" | "unverified"]> = [
    ["psu-deepcool-pn750m", "case-antec-nx292", "ok"],
    ["psu-corsair-hx1000i-atx31", "case-antec-nx292", "error"],
    ["psu-corsair-hx1000i-atx31", "case-deepcool-ch370", "error"],
    ["psu-corsair-hx1000i-atx31", "case-lianli-lancool-207", "error"],
    ["psu-corsair-hx1000i-atx31", "case-lianli-lancool-216", "ok"],
    ["psu-corsair-hx1000i-atx31", "case-fractal-north-mesh", "info"],
    ["psu-corsair-hx1000i-atx31", "case-ant-esports-ice-100-tg", "unverified"],
    ["psu-ant-esports-vs500l", "case-lianli-lancool-216", "unverified"],
  ];

  for (const [psuId, caseId, expected] of psuLengthCases) {
    it(`F03 matrix: ${psuId} in ${caseId} -> ${expected}`, () => {
      const b = createEmptyResolvedBuild();
      b.psu = getPart(psuId, "psu");
      b.case = getPart(caseId, "case");
      const f03 = evaluateBuild(b).issues.find((i) => i.ruleId === "F03");
      if (expected === "ok") expect(f03).toBeUndefined();
      else expect(f03?.severity).toBe(expected);
    });
  }

  const gpuCasePairs: Array<[string, string, string | null, "ok" | "error" | "unverified"]> = [
    ["gpu-msi-rtx-5070-ventus-2x-oc-12g", "case-deepcool-ch370", null, "ok"],
    ["gpu-asus-tuf-rtx-5080-oc-16g", "case-deepcool-ch370", null, "error"],
    ["gpu-asus-tuf-rtx-5080-oc-16g", "case-corsair-4000d-airflow", null, "ok"],
    [
      "gpu-asus-tuf-rtx-5080-oc-16g",
      "case-corsair-4000d-airflow",
      "cooler-arctic-lf3-360",
      "error",
    ],
    ["gpu-asus-tuf-rtx-5080-oc-16g", "case-lianli-lancool-216", "cooler-arctic-lf3-360", "ok"],
    [
      "gpu-zotac-rtx-5070-ti-solid-sff-16g",
      "case-corsair-4000d-airflow",
      "cooler-arctic-lf3-360",
      "ok",
    ],
    [
      "gpu-msi-rtx-5070-ti-gaming-trio-16g",
      "case-corsair-4000d-airflow",
      "cooler-arctic-lf3-360",
      "error",
    ],
    ["gpu-msi-rtx-5070-ventus-2x-oc-12g", "case-ant-esports-ice-100-tg", null, "unverified"],
  ];

  for (const [gpuId, caseId, coolerId, expected] of gpuCasePairs) {
    it(`G01 matrix: ${gpuId} in ${caseId} (cooler=${coolerId ?? "none"}) -> ${expected}`, () => {
      const b = createEmptyResolvedBuild();
      b.gpu = getPart(gpuId, "gpu");
      b.case = getPart(caseId, "case");
      if (coolerId) b.cpu_cooler = getPart(coolerId, "cpu_cooler");
      const g01 = evaluateBuild(b).issues.find((i) => i.ruleId === "G01");
      if (expected === "ok") expect(g01).toBeUndefined();
      else expect(g01?.severity).toBe(expected);
    });
  }

  const airCoolerCasePairs: Array<[string, string, "ok" | "error" | "unverified"]> = [
    ["cooler-deepcool-ag400", "case-antec-nx292", "ok"],
    ["cooler-deepcool-ak620", "case-antec-nx292", "error"],
    ["cooler-noctua-nh-d15", "case-msi-mag-forge-120a", "error"],
    ["cooler-noctua-nh-d15", "case-lianli-lancool-216", "ok"],
    ["cooler-noctua-nh-l9a-am5", "case-cm-nr200p", "ok"],
    ["cooler-deepcool-ak620", "case-cm-nr200p", "error"],
    ["cooler-deepcool-ak400", "case-ant-esports-ice-100-tg", "unverified"],
  ];

  for (const [coolerId, caseId, expected] of airCoolerCasePairs) {
    it(`K02 matrix: ${coolerId} in ${caseId} -> ${expected}`, () => {
      const b = createEmptyResolvedBuild();
      b.cpu_cooler = getPart(coolerId, "cpu_cooler");
      b.case = getPart(caseId, "case");
      const k02 = evaluateBuild(b).issues.find((i) => i.ruleId === "K02");
      if (expected === "ok") expect(k02).toBeUndefined();
      else expect(k02?.severity).toBe(expected);
    });
  }

  const aioMountPairs: Array<[string, string, "top" | "front" | "side" | "error"]> = [
    ["cooler-arctic-lf3-360", "case-lianli-lancool-216", "top"],
    ["cooler-arctic-lf3-360", "case-montech-air-903-max", "top"],
    ["cooler-arctic-lf3-360", "case-corsair-4000d-airflow", "front"],
    ["cooler-arctic-lf3-360", "case-nzxt-h5-flow-2024", "front"],
    ["cooler-deepcool-le520-240", "case-cm-nr200p", "side"],
    ["cooler-arctic-lf3-360", "case-cm-nr200p", "error"],
    ["cooler-arctic-lf3-360", "case-msi-mag-forge-120a", "error"],
  ];

  for (const [coolerId, caseId, expected] of aioMountPairs) {
    it(`K05 placement matrix: ${coolerId} in ${caseId} -> ${expected}`, () => {
      const b = createEmptyResolvedBuild();
      b.cpu_cooler = getPart(coolerId, "cpu_cooler");
      b.case = getPart(caseId, "case");
      const res = evaluateBuild(b);
      if (expected === "error") {
        expect(res.issues.find((i) => i.ruleId === "K05")?.severity).toBe("error");
      } else {
        expect(res.radiatorPlacement).toBe(expected);
      }
    });
  }

  const upsSizingPairs: Array<[string | null, string, "ok" | "warn" | "error"]> = [
    [null, "ups-apc-bx600c-in", "ok"],
    ["gpu-sapphire-pulse-rx-6600-8g", "ups-apc-bx600c-in", "error"],
    ["gpu-msi-rtx-5070-ventus-2x-oc-12g", "ups-apc-bx600c-in", "error"],
    ["gpu-msi-rtx-5070-ventus-2x-oc-12g", "ups-microtek-legend-1000", "warn"],
    ["gpu-msi-rtx-5070-ventus-2x-oc-12g", "ups-apc-smc1500i", "ok"],
    ["gpu-asus-tuf-rtx-5080-oc-16g", "ups-apc-bx1100c-in", "warn"],
    ["gpu-asus-tuf-rtx-5080-oc-16g", "ups-microtek-max-plus-2000", "ok"],
  ];

  for (const [gpuId, upsId, expected] of upsSizingPairs) {
    it(`U01/U02 matrix: ${gpuId ?? "iGPU-only"} on ${upsId} -> ${expected}`, () => {
      const b = makeCleanMidrangeBuild();
      b.gpu = gpuId ? getPart(gpuId, "gpu") : undefined;
      b.ups = getPart(upsId, "ups");
      if (gpuId === null || gpuId === "gpu-sapphire-pulse-rx-6600-8g") {
        b.psu = getPart("psu-msi-mag-a550bn", "psu");
      }
      const issues = evaluateBuild(b).issues;
      const u01 = issues.find((i) => i.ruleId === "U01");
      const u02 = issues.find((i) => i.ruleId === "U02");
      if (expected === "error") expect(u01?.severity).toBe("error");
      else if (expected === "warn") expect(u02?.severity).toBe("warning");
      else {
        expect(u01).toBeUndefined();
        expect(u02).toBeUndefined();
      }
    });
  }

  const efficiencyTests: Array<
    ["titanium" | "platinum" | "gold" | "silver" | "bronze" | "white" | "none" | null, number]
  > = [
    ["titanium", 0.92],
    ["platinum", 0.9],
    ["gold", 0.88],
    ["silver", 0.86],
    ["bronze", 0.85],
    ["white", 0.8],
    ["none", 0.75],
    [null, 0.82],
  ];

  for (const [eff, expectedVal] of efficiencyTests) {
    it(`UPS AC efficiency factor for PSU efficiency=${String(eff)} is ${expectedVal}`, () => {
      const b = makeCleanMidrangeBuild();
      if (b.psu) b.psu.specs.efficiency = eff;
      const p = computePowerSummary(b);
      const u = computeUpsSummary(b, p);
      expect(u?.psuEfficiency).toBe(expectedVal);
    });
  }

  it("filterCompatibleParts filters all 10 categories cleanly without throwing", () => {
    const b = makeCleanMidrangeBuild();
    const cats = [
      "cpu",
      "cpu_cooler",
      "motherboard",
      "memory",
      "storage",
      "gpu",
      "case",
      "psu",
      "ups",
      "monitor",
    ] as const;
    for (const cat of cats) {
      const candidates = getAllByCategory(cat);
      const results = filterCompatibleParts(b, cat, candidates);
      expect(results.length).toBe(candidates.length);
    }
  });
});
