import { describe, expect, it } from "vitest";
import { createEmptyResolvedBuild, evaluateBuild } from "../src/index.ts";
import { getPart, makeCleanMidrangeBuild } from "./helpers.ts";

describe("CPU & Motherboard rules (C01-C03)", () => {
  it("C01 pass: matching AM5 socket produces no C01 issue", () => {
    const res = evaluateBuild(makeCleanMidrangeBuild());
    expect(res.issues.filter((i) => i.ruleId === "C01")).toEqual([]);
  });

  it("C01 fail: AM5 CPU on LGA1700 board emits error with filter fixes", () => {
    const b = makeCleanMidrangeBuild();
    b.motherboard = getPart("mobo-msi-z790-gaming-plus-wifi", "motherboard");
    const c01 = evaluateBuild(b).issues.find((i) => i.ruleId === "C01");
    expect(c01?.severity).toBe("error");
    expect(c01?.fixes.length).toBe(2);
  });

  it("C01 unverified: null socket emits unverified", () => {
    const b = makeCleanMidrangeBuild();
    if (b.cpu) b.cpu.specs.socket = null;
    const c01 = evaluateBuild(b).issues.find((i) => i.ruleId === "C01");
    expect(c01?.severity).toBe("unverified");
  });

  it("C02 pass: Ryzen 7000 on B650 is out-of-box supported", () => {
    const res = evaluateBuild(makeCleanMidrangeBuild());
    expect(res.issues.filter((i) => i.ruleId === "C02")).toEqual([]);
  });

  it("C02 warn (flashback): Ryzen 9000 on B650 with BIOS Flashback", () => {
    const b = makeCleanMidrangeBuild();
    b.cpu = getPart("cpu-amd-r5-9600x", "cpu");
    b.motherboard = getPart("mobo-msi-b650m-gaming-plus-wifi", "motherboard");
    const c02 = evaluateBuild(b).issues.find((i) => i.ruleId === "C02");
    expect(c02?.severity).toBe("warning");
    expect(c02?.detail).toContain("BIOS Flashback");
  });

  it("C02 warn (no flashback): Ryzen 5000 on MSI B450M-A PRO MAX II without flashback", () => {
    const b = createEmptyResolvedBuild();
    b.cpu = getPart("cpu-amd-r5-5600", "cpu");
    b.motherboard = getPart("mobo-msi-b450m-a-pro-max-ii", "motherboard");
    const c02 = evaluateBuild(b).issues.find((i) => i.ruleId === "C02");
    expect(c02?.severity).toBe("warning");
    expect(c02?.detail).toContain("lacks BIOS Flashback");
  });

  it("C02 unverified: CPU family absent from board cpu_support list", () => {
    const b = makeCleanMidrangeBuild();
    if (b.cpu) b.cpu.specs.family = "Ryzen 10000";
    const c02 = evaluateBuild(b).issues.find((i) => i.ruleId === "C02");
    expect(c02?.severity).toBe("unverified");
  });

  it("C03 pass: CPU with iGPU and no discrete GPU emits no C03", () => {
    const b = createEmptyResolvedBuild();
    b.cpu = getPart("cpu-amd-r5-7600", "cpu");
    expect(evaluateBuild(b).issues.filter((i) => i.ruleId === "C03")).toEqual([]);
  });

  it("C03 warn: F-SKU CPU without GPU emits display-output warning", () => {
    const b = createEmptyResolvedBuild();
    b.cpu = getPart("cpu-intel-i5-14400f", "cpu");
    const c03 = evaluateBuild(b).issues.find((i) => i.ruleId === "C03");
    expect(c03?.severity).toBe("warning");
    expect(c03?.fixes.length).toBe(2);
  });

  it("C03 unverified: null igpu with no discrete GPU emits unverified", () => {
    const b = createEmptyResolvedBuild();
    b.cpu = getPart("cpu-intel-i5-14400f", "cpu");
    b.cpu.specs.igpu = null;
    const c03 = evaluateBuild(b).issues.find((i) => i.ruleId === "C03");
    expect(c03?.severity).toBe("unverified");
  });
});

describe("Memory rules (M01-M06)", () => {
  it("M01 pass: DDR5 on AM5 board & CPU", () => {
    expect(
      evaluateBuild(makeCleanMidrangeBuild()).issues.filter((i) => i.ruleId === "M01"),
    ).toEqual([]);
  });

  it("M01 fail: DDR4 kit on DDR5 motherboard and AM5 CPU", () => {
    const b = makeCleanMidrangeBuild();
    b.memory = [{ part: getPart("ram-gskill-ripjaws-16g-2x8-ddr4-3200", "memory"), qty: 1 }];
    const m01 = evaluateBuild(b).issues.filter((i) => i.ruleId === "M01");
    expect(m01.length).toBe(2);
    expect(m01.every((i) => i.severity === "error")).toBe(true);
  });

  it("M01 unverified: null memory type on RAM or board/CPU", () => {
    const b = makeCleanMidrangeBuild();
    const kit = getPart("ram-gskill-flare-32g-2x16-ddr5-6000-cl30", "memory");
    kit.specs.type = null;
    b.memory = [{ part: kit, qty: 1 }];
    expect(
      evaluateBuild(b).issues.some((i) => i.ruleId === "M01" && i.severity === "unverified"),
    ).toBe(true);

    const bCpuOnly = createEmptyResolvedBuild();
    bCpuOnly.cpu = getPart("cpu-amd-r5-7600", "cpu");
    bCpuOnly.memory = [{ part: kit, qty: 1 }];
    expect(
      evaluateBuild(bCpuOnly).issues.some((i) => i.ruleId === "M01" && i.severity === "unverified"),
    ).toBe(true);
  });

  it("M02 pass & fail & unverified: DIMM slot count", () => {
    const b = makeCleanMidrangeBuild();
    b.motherboard = getPart("mobo-msi-pro-b650m-b", "motherboard"); // 2 DIMM slots
    expect(evaluateBuild(b).issues.filter((i) => i.ruleId === "M02")).toEqual([]);

    b.memory = [{ part: getPart("ram-gskill-flare-32g-2x16-ddr5-6000-cl30", "memory"), qty: 2 }]; // 4 modules
    const fail = evaluateBuild(b).issues.find((i) => i.ruleId === "M02");
    expect(fail?.severity).toBe("error");
    expect(fail?.values).toEqual({ required: 4, available: 2, unit: "count" });

    b.motherboard.specs.dimm_slots = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "M02")?.severity).toBe("unverified");
  });

  it("M03 pass & fail & unverified: total RAM GB vs board max", () => {
    const b = makeCleanMidrangeBuild();
    b.motherboard = getPart("mobo-msi-pro-b650m-b", "motherboard");
    b.motherboard.specs.max_memory_gb = 32;
    expect(evaluateBuild(b).issues.filter((i) => i.ruleId === "M03")).toEqual([]);

    b.memory = [{ part: getPart("ram-gskill-flare-64g-2x32-ddr5-6000-cl30", "memory"), qty: 1 }];
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "M03")?.severity).toBe("error");

    b.motherboard.specs.max_memory_gb = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "M03")?.severity).toBe("unverified");
  });

  it("M04 info: DDR5-6000 exceeds Ryzen 7000 5200 MT/s official JEDEC spec", () => {
    const res = evaluateBuild(makeCleanMidrangeBuild());
    expect(res.issues.find((i) => i.ruleId === "M04")?.severity).toBe("info");
  });

  it("M04 pass: DDR4-3200 within Ryzen 5000 3200 MT/s official spec", () => {
    const b = createEmptyResolvedBuild();
    b.cpu = getPart("cpu-amd-r5-5600", "cpu");
    b.motherboard = getPart("mobo-msi-b550m-pro-vdh-wifi", "motherboard");
    b.memory = [{ part: getPart("ram-gskill-ripjaws-16g-2x8-ddr4-3200", "memory"), qty: 1 }];
    expect(evaluateBuild(b).issues.filter((i) => i.ruleId === "M04")).toEqual([]);
  });

  it("M05 warn: 4-stick DDR5 > 5600 MT/s emits stability warning", () => {
    const b = makeCleanMidrangeBuild();
    b.memory = [{ part: getPart("ram-gskill-flare-32g-2x16-ddr5-6000-cl30", "memory"), qty: 2 }];
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "M05")?.severity).toBe("warning");
  });

  it("M06 warn: mixing two distinct memory kits emits warning", () => {
    const b = makeCleanMidrangeBuild();
    b.memory = [
      { part: getPart("ram-gskill-flare-32g-2x16-ddr5-6000-cl30", "memory"), qty: 1 },
      { part: getPart("ram-corsair-vengeance-32g-2x16-ddr5-6000-cl30", "memory"), qty: 1 },
    ];
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "M06")?.severity).toBe("warning");
  });
});

describe("Form Factor & PSU Length rules (F01-F04)", () => {
  it("F01 pass, fail, unverified: motherboard form factor vs case", () => {
    expect(
      evaluateBuild(makeCleanMidrangeBuild()).issues.filter((i) => i.ruleId === "F01"),
    ).toEqual([]);

    const b = makeCleanMidrangeBuild();
    b.motherboard = getPart("mobo-msi-b650-gaming-plus-wifi", "motherboard"); // ATX
    b.case = getPart("case-deepcool-ch370", "case"); // mATX/ITX
    const f01 = evaluateBuild(b).issues.find((i) => i.ruleId === "F01");
    expect(f01?.severity).toBe("error");
    expect(f01?.fixes.length).toBe(2);

    b.case.specs.mobo_form_factors = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "F01")?.severity).toBe("unverified");
  });

  it("F02 pass, fail (ATX in ITX), info (SFX in ATX), unverified", () => {
    const b = makeCleanMidrangeBuild();
    expect(evaluateBuild(b).issues.filter((i) => i.ruleId === "F02")).toEqual([]);

    // ATX PSU in SFX-only NR200P -> error
    b.case = getPart("case-cm-nr200p", "case");
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "F02")?.severity).toBe("error");

    // SFX PSU in ATX-only Lancool 216 -> info (needs bracket)
    b.case = getPart("case-lianli-lancool-216", "case");
    b.psu = getPart("psu-corsair-sf750-atx31", "psu");
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "F02")?.severity).toBe("info");

    // Missing PSU form factor -> unverified
    b.psu.specs.form_factor = null;
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "F02")?.severity).toBe("unverified");
  });

  it("F03 pass, fail (180mm PSU in 160mm case), cage warning/info, and unverified", () => {
    // Pass
    expect(
      evaluateBuild(makeCleanMidrangeBuild()).issues.filter((i) => i.ruleId === "F03"),
    ).toEqual([]);

    // Fail: 180 mm HX1000i in 160 mm Antec NX292
    const b = makeCleanMidrangeBuild();
    b.case = getPart("case-antec-nx292", "case");
    b.psu = getPart("psu-corsair-hx1000i-atx31", "psu");
    const f03 = evaluateBuild(b).issues.find((i) => i.ruleId === "F03");
    expect(f03?.severity).toBe("error");
    expect(f03?.detail).toContain("Max PSU length 160 mm · selected 180 mm");
    expect(f03?.values).toEqual({ required: 180, available: 160, unit: "mm" });

    // Cage info without 3.5" HDD vs warning with 3.5" HDD (Fractal North: 255mm max, 155mm with cage)
    const cageBuild = makeCleanMidrangeBuild();
    cageBuild.case = getPart("case-fractal-north-mesh", "case");
    cageBuild.psu = getPart("psu-corsair-hx1000i-atx31", "psu"); // 180mm > 155mm cage, <= 255mm max
    expect(evaluateBuild(cageBuild).issues.find((i) => i.ruleId === "F03")?.severity).toBe("info");

    cageBuild.storage.push({ part: getPart("hdd-seagate-barracuda-2tb", "storage"), qty: 1 });
    expect(evaluateBuild(cageBuild).issues.find((i) => i.ruleId === "F03")?.severity).toBe(
      "warning",
    );

    // Unverified case with null max_psu_length_mm
    const unv = makeCleanMidrangeBuild();
    unv.case = getPart("case-ant-esports-ice-100-tg", "case");
    expect(evaluateBuild(unv).issues.find((i) => i.ruleId === "F03")?.severity).toBe("unverified");
  });

  it("F04 info: tight PSU cable clearance (< 10 mm)", () => {
    const b = makeCleanMidrangeBuild();
    b.case = getPart("case-antec-nx292", "case");
    b.case.specs.max_psu_length_mm = 145;
    b.psu = getPart("psu-deepcool-pn750m", "psu"); // 140mm -> 5mm margin
    expect(evaluateBuild(b).issues.find((i) => i.ruleId === "F04")?.severity).toBe("info");
  });
});
