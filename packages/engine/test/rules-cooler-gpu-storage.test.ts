import { describe, expect, it } from "vitest";
import { createEmptyResolvedBuild, evaluateBuild } from "../src/index.ts";
import { getPart, makeCleanMidrangeBuild } from "./helpers.ts";

describe("Cooler & GPU rules (K01-K09, G01-G04)", () => {
  it("K01 pass, fail, unverified: cooler socket mounting", () => {
    expect(
      evaluateBuild(makeCleanMidrangeBuild()).issues.filter((i) => i.ruleId === "K01"),
    ).toEqual([]);

    const b = makeCleanMidrangeBuild();
    b.cpu = getPart("cpu-intel-i5-14400f", "cpu");
    b.cpu_cooler = getPart("cooler-noctua-nh-l9a-am5", "cpu_cooler"); // AM5 only
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "K01")?.severity).toBe("error");

    b.cpu_cooler.specs.sockets = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "K01")?.severity).toBe("unverified");
  });

  it("K02 & K03: air cooler height pass, tight margin info, fail, and unverified", () => {
    const b = makeCleanMidrangeBuild();
    b.case = getPart("case-antec-nx292", "case"); // 155mm max cooler
    b.cpu_cooler = getPart("cooler-deepcool-ag400", "cpu_cooler"); // 150mm -> 5mm margin (not < 5)
    expect(evaluateBuild(b).issues.filter((i) => i.ruleId === "K02" || i.ruleId === "K03")).toEqual(
      [],
    );

    // 154mm in 155mm -> 1mm tight fit info (K03)
    b.cpu_cooler = getPart("cooler-thermalright-ps120-se", "cpu_cooler");
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "K03")?.severity).toBe("info");

    // 165mm NH-D15 in 155mm -> K02 error
    b.cpu_cooler = getPart("cooler-noctua-nh-d15", "cpu_cooler");
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "K02")?.severity).toBe("error");

    // Null height -> K02 unverified
    b.cpu_cooler.specs.height_mm = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "K02")?.severity).toBe("unverified");

    // Null cooler type -> K02 unverified
    b.cpu_cooler.specs.type = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "K02")?.severity).toBe("unverified");
  });

  it("K04 warn: tall RAM exceeds air cooler RAM clearance", () => {
    const b = makeCleanMidrangeBuild();
    b.cpu_cooler = getPart("cooler-noctua-nh-d15", "cpu_cooler"); // 32mm RAM clearance
    b.memory = [
      { part: getPart("ram-gskill-trident-z5-rgb-32g-2x16-ddr5-6400", "memory"), qty: 1 },
    ]; // 44mm
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "K04")?.severity).toBe("warning");
  });

  it("K05 & radiator placement solver: picks top when supported, falls back to front, errors when unsupported, unverified on null", () => {
    // Lancool 216 supports 360 top & front -> picks top
    const topBuild = makeCleanMidrangeBuild();
    topBuild.cpu_cooler = getPart("cooler-arctic-lf3-360", "cpu_cooler");
    const topEval = evaluateBuild(topBuild);
    expect(topEval.radiatorPlacement).toBe("top");
    expect(topEval.issues.filter((i) => i.ruleId === "K05")).toEqual([]);

    // Corsair 4000D supports 360 front ONLY -> picks front; 348mm GPU fails G01 against 305mm front-rad clearance!
    const frontBuild = makeCleanMidrangeBuild();
    frontBuild.case = getPart("case-corsair-4000d-airflow", "case");
    frontBuild.cpu_cooler = getPart("cooler-arctic-lf3-360", "cpu_cooler");
    frontBuild.gpu = getPart("gpu-asus-tuf-rtx-5080-oc-16g", "gpu"); // 348mm > 305mm
    const frontEval = evaluateBuild(frontBuild);
    expect(frontEval.radiatorPlacement).toBe("front");
    const g01 = frontEval.issues.find((i) => i.ruleId === "G01");
    expect(g01?.severity).toBe("error");
    expect(g01?.detail).toContain("front-mounted 360 mm radiator");
    expect(g01?.values).toEqual({ required: 348, available: 305, unit: "mm" });

    // Front radiator fallback math when max_gpu_length_front_rad_mm is null
    const frontFallback = makeCleanMidrangeBuild();
    frontFallback.case = getPart("case-corsair-4000d-airflow", "case");
    frontFallback.case.specs.max_gpu_length_front_rad_mm = null;
    frontFallback.cpu_cooler = getPart("cooler-arctic-lf3-360", "cpu_cooler"); // 38 + 25 = 63mm -> 360 - 63 = 297mm
    frontFallback.gpu = getPart("gpu-gigabyte-rx-7800-xt-gaming-oc-16g", "gpu"); // 302mm > 297mm
    expect(
      evaluateBuild(frontFallback).issues.find((i) => i.ruleId === "G01")?.values?.available,
    ).toBe(297);

    // NR200P has no 360mm mount -> K05 error
    const noMount = makeCleanMidrangeBuild();
    noMount.case = getPart("case-cm-nr200p", "case");
    noMount.cpu_cooler = getPart("cooler-arctic-lf3-360", "cpu_cooler");
    expect(evaluateBuild(noMount).issues.find((i) => i.ruleId === "K05")?.severity).toBe("error");

    // Null radiator_support -> K05 unverified
    noMount.case.specs.radiator_support = null;
    expect(evaluateBuild(noMount).issues.find((i) => i.ruleId === "K05")?.severity).toBe(
      "unverified",
    );
  });

  it("K08 & K09: missing cooler warning, stock cooler high-TDP warning, undersized cooler warning", () => {
    const b = makeCleanMidrangeBuild();
    b.cpu = getPart("cpu-amd-r7-7800x3d", "cpu"); // bundled_cooler: false
    b.cpu_cooler = undefined;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "K09")?.severity).toBe("warning");

    // Null bundled_cooler -> K09 unverified
    b.cpu.specs.bundled_cooler = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "K09")?.severity).toBe("unverified");

    // Bundled cooler with >120W peak (i5-14400F: 148W peak, bundled_cooler: true) -> K08 warning
    const stockHigh = createEmptyResolvedBuild();
    stockHigh.cpu = getPart("cpu-intel-i5-14400f", "cpu");
    expect(evaluateBuild(stockHigh).issues.find((i) => i.ruleId === "K08")?.severity).toBe(
      "warning",
    );

    // Low-profile 95W cooler on 230W Ryzen 9 9950X -> K08 warning
    const lowCooler = makeCleanMidrangeBuild();
    lowCooler.cpu = getPart("cpu-amd-r9-9950x", "cpu");
    lowCooler.cpu_cooler = getPart("cooler-noctua-nh-l9a-am5", "cpu_cooler");
    expect(evaluateBuild(lowCooler).issues.find((i) => i.ruleId === "K08")?.severity).toBe(
      "warning",
    );
  });

  it("G01-G04: GPU length tight margin, unverified, slot thickness error, height warning", () => {
    // Tight GPU margin (< 10 mm -> G02 info)
    const tight = makeCleanMidrangeBuild();
    tight.case = getPart("case-deepcool-ch370", "case"); // 320mm max
    tight.gpu = getPart("gpu-sapphire-pulse-rx-9070-xt-16g", "gpu"); // 320mm -> 0mm margin
    expect(evaluateBuild(tight).issues.find((i) => i.ruleId === "G02")?.severity).toBe("info");

    // Unverified case GPU length -> G01 unverified
    const unv = makeCleanMidrangeBuild();
    unv.case = getPart("case-ant-esports-ice-100-tg", "case");
    expect(evaluateBuild(unv).issues.find((i) => i.ruleId === "G01")?.severity).toBe("unverified");

    // 3.6-slot GPU in 3-slot NR200P -> G03 error
    const thick = makeCleanMidrangeBuild();
    thick.case = getPart("case-cm-nr200p", "case"); // max_gpu_slots: 3
    thick.gpu = getPart("gpu-asus-tuf-rtx-5080-oc-16g", "gpu"); // slots: 3.6
    expect(evaluateBuild(thick).issues.find((i) => i.ruleId === "G03")?.severity).toBe("error");

    // GPU height warning (G04)
    thick.case.specs.max_gpu_height_mm = 130;
    expect(evaluateBuild(thick).issues.find((i) => i.ruleId === "G04")?.severity).toBe("warning");
  });
});

describe("Storage rules (S01-S05)", () => {
  it("S01 pass, fail, unverified: NVMe drives vs M.2 slots", () => {
    const b = makeCleanMidrangeBuild();
    expect(evaluateBuild(b).issues.filter((i) => i.ruleId === "S01")).toEqual([]);

    // 3 NVMe drives on 2-slot B650M -> S01 error
    b.storage = [{ part: getPart("ssd-wd-sn580-1tb", "storage"), qty: 3 }];
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "S01")?.severity).toBe("error");

    // Null m2_slots -> S01 unverified
    if (b.motherboard) b.motherboard.specs.m2_slots = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "S01")?.severity).toBe("unverified");
  });

  it("S02 & S03: M.2 lane sharing disables SATA ports and triggers S02/S03", () => {
    // ASUS TUF B550-PLUS has 2 M.2 slots (2nd disables SATA 5 & 6) and 6 SATA ports -> 4 usable SATA
    const b = createEmptyResolvedBuild();
    b.motherboard = getPart("mobo-asus-tuf-b550-plus-wifi-ii", "motherboard");
    b.storage = [
      { part: getPart("ssd-wd-sn580-1tb", "storage"), qty: 2 },
      { part: getPart("ssd-crucial-mx500-1tb", "storage"), qty: 4 },
    ];
    const okEval = evaluateBuild(b);
    expect(okEval.issues.find((i) => i.ruleId === "S03")?.severity).toBe("info");
    expect(okEval.issues.filter((i) => i.ruleId === "S02")).toEqual([]);

    // 5 SATA drives > 4 usable -> S02 error
    b.storage = [
      { part: getPart("ssd-wd-sn580-1tb", "storage"), qty: 2 },
      { part: getPart("ssd-crucial-mx500-1tb", "storage"), qty: 5 },
    ];
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "S02")?.severity).toBe("error");

    // Null sata_ports -> S02 unverified
    b.motherboard.specs.sata_ports = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "S02")?.severity).toBe("unverified");
  });

  it("S04: 3.5-inch and 2.5-inch drive bays (3.5-inch bays accept 2.5-inch drives)", () => {
    const b = createEmptyResolvedBuild();
    b.case = getPart("case-lianli-lancool-207", "case"); // bays_2_5: 2, bays_3_5: 0
    b.storage = [{ part: getPart("hdd-seagate-barracuda-2tb", "storage"), qty: 1 }];
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "S04")?.severity).toBe("error");

    // Lancool 216: bays_2_5: 2, bays_3_5: 2 -> 4x 2.5" drives fit; 5x fail
    b.case = getPart("case-lianli-lancool-216", "case");
    b.storage = [{ part: getPart("ssd-crucial-mx500-1tb", "storage"), qty: 4 }];
    expect(evaluateBuild(b).issues.filter((i) => i.ruleId === "S04")).toEqual([]);

    b.storage = [{ part: getPart("ssd-crucial-mx500-1tb", "storage"), qty: 5 }];
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "S04")?.severity).toBe("error");
  });

  it("S05 info: Gen5 NVMe in Gen4 M.2 slot", () => {
    const b = makeCleanMidrangeBuild(); // B650M-A WiFi has Gen4 M.2 slots
    b.storage = [{ part: getPart("ssd-crucial-t700-2tb", "storage"), qty: 1 }];
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "S05")?.severity).toBe("info");
  });
});
