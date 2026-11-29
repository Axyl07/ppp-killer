import { describe, expect, it } from "vitest";
import { ceilTo50, computePowerSummary, computeUpsSummary, evaluateBuild } from "../src/index.ts";
import { getAllByCategory, getPart, makeCleanMidrangeBuild } from "./helpers.ts";

describe("Power & UPS physics model (§10 hand-computed fixtures)", () => {
  it("computes exact dcPeakW, recommendedPsuW, acPeakW, fallbackVA, and runtime range", () => {
    // Clean midrange build:
    // CPU R5 7600 peak_w = 88
    // GPU MSI RTX 5070 tbp_w = 250
    // Board mATX = 40
    // RAM 2 modules * 5 = 10
    // Storage 1x NVMe = 8
    // Cooler air = 0; Case Lancool 216 included_fans = 3 -> 3*3 = 9
    // Total dcPeakW = 88 + 250 + 40 + 10 + 8 + 9 = 405 W
    // recommendedPsuW = ceilTo50(405 * 1.3 = 526.5) = 550 W
    const b = makeCleanMidrangeBuild();
    b.monitor = [{ part: getPart("mon-lg-27gr75q", "monitor"), qty: 1 }]; // max_w = 48
    b.ups = getPart("ups-apc-smc1500i", "ups"); // 900 W pure sine, 12V 7Ah x2 = 168 Wh

    const power = computePowerSummary(b);
    expect(power.dcPeakW).toBe(405);
    expect(power.recommendedPsuW).toBe(550);
    expect(power.psuWattageW).toBe(750);
    expect(power.headroomPct).toBe(46);

    // PSU PN750M is gold (eff = 0.88):
    // acPeakW = ceil(405 / 0.88) + 48 = ceil(460.227) + 48 = 461 + 48 = 509 W
    // fallbackVA = ceil(509 / 0.6) = 849 VA
    // acTypicalW = 0.6 * 509 = 305.4 W
    // runtimeMin = (168 * 0.7 / 305.4) * 60 = 23.104 min -> [floor(16.17)=16, ceil(25.41)=26]
    const ups = computeUpsSummary(b, power, getAllByCategory("ups"));
    expect(ups?.acPeakW).toBe(509);
    expect(ups?.fallbackVA).toBe(849);
    expect(ups?.runtimeRangeMin).toEqual([16, 26]);
    expect(ups?.runtimeLabel).toBe("≈ 16–26 min · for safe shutdown");
    expect(ups?.recommendedUpsIds[0]).toBe("ups-apc-smc1500i");
    expect(ups?.recommendedUpsIds).toContain("ups-cyberpower-cp1500epfclcd");
  });

  it("ceilTo50 handles 0 and multiples cleanly", () => {
    expect(ceilTo50(0)).toBe(0);
    expect(ceilTo50(500)).toBe(500);
    expect(ceilTo50(501)).toBe(550);
  });
});

describe("PSU & UPS rules (P01-P05, U01-U05)", () => {
  it("P01 & P02: pass, low headroom warning, underpowered error, unverified", () => {
    // 405W on 750W -> pass
    expect(
      evaluateBuild(makeCleanMidrangeBuild()).issues.filter(
        (i) => i.ruleId === "P01" || i.ruleId === "P02",
      ),
    ).toEqual([]);

    // 405W + 9950X (230W) + 5080 (360W) = ~657W on 750W -> >80% (600W) -> P02 warning
    const high = makeCleanMidrangeBuild();
    high.cpu = getPart("cpu-amd-r9-9950x", "cpu");
    high.gpu = getPart("gpu-asus-tuf-rtx-5080-oc-16g", "gpu");
    expect(evaluateBuild(high).issues.find((i) => i.ruleId === "P02")?.severity).toBe("warning");

    // Same build on 550W PSU -> P01 error
    high.psu = getPart("psu-msi-mag-a550bn", "psu");
    expect(evaluateBuild(high).issues.find((i) => i.ruleId === "P01")?.severity).toBe("error");

    // Null PSU wattage -> P01 unverified
    high.psu.specs.wattage_w = null;
    expect(evaluateBuild(high).issues.find((i) => i.ruleId === "P01")?.severity).toBe("unverified");
  });

  it("P03: native 12V-2x6 pass, adapter-capable info, insufficient 8-pin error, unverified", () => {
    // Native 12V-2x6 on PN750M -> pass
    expect(
      evaluateBuild(makeCleanMidrangeBuild()).issues.filter((i) => i.ruleId === "P03"),
    ).toEqual([]);

    // RTX 5070 (12V-2x6, adapter_8pin_count: 2) on MAG A650BN (0 native, 2x 8-pin) -> info
    const adap = makeCleanMidrangeBuild();
    adap.psu = getPart("psu-msi-mag-a650bn", "psu");
    expect(evaluateBuild(adap).issues.find((i) => i.ruleId === "P03")?.severity).toBe("info");

    // RTX 5080 (adapter_8pin_count: 3) on MAG A650BN (only 2x 8-pin) -> error
    adap.gpu = getPart("gpu-asus-tuf-rtx-5080-oc-16g", "gpu");
    expect(evaluateBuild(adap).issues.find((i) => i.ruleId === "P03")?.severity).toBe("error");

    // Standard 2x 8-pin GPU on PSU with 1x 8-pin -> error
    const std = makeCleanMidrangeBuild();
    std.gpu = getPart("gpu-sapphire-pulse-rx-7800-xt-16g", "gpu");
    std.psu = getPart("psu-msi-mag-a650bn", "psu");
    if (std.psu.specs.connectors) std.psu.specs.connectors.pcie_8pin = 1;
    expect(evaluateBuild(std).issues.find((i) => i.ruleId === "P03")?.severity).toBe("error");

    // Unverified PSU with null connectors -> P03 unverified
    std.psu = getPart("psu-ant-esports-vs500l", "psu");
    expect(evaluateBuild(std).issues.find((i) => i.ruleId === "P03")?.severity).toBe("unverified");
  });

  it("P04 warn & P05 info: EPS mismatch and 300W+ GPU on ATX 2.x PSU", () => {
    const b = makeCleanMidrangeBuild(); // B650M-A WiFi needs 8+8 (2 EPS)
    b.psu = getPart("psu-msi-mag-a650bn", "psu"); // 1 EPS, ATX 2.x
    b.gpu = getPart("gpu-sapphire-pulse-rx-9070-xt-16g", "gpu"); // 304W TBP
    const res = evaluateBuild(b);
    expect(res.issues.find((i) => i.ruleId === "P04")?.severity).toBe("warning");
    expect(res.issues.find((i) => i.ruleId === "P05")?.severity).toBe("info");
  });

  it("U01-U05: UPS overload error, >80% warning, APFC stepped-sine warning vs info, runtime, outlets", () => {
    // 600VA / 360W stepped-sine UPS on 405W DC (~496W AC) build -> U01 error + U03 warning + U04 info
    const overload = makeCleanMidrangeBuild();
    overload.ups = getPart("ups-apc-bx600c-in", "ups");
    const ovRes = evaluateBuild(overload);
    expect(ovRes.issues.find((i) => i.ruleId === "U01")?.severity).toBe("error");
    expect(ovRes.issues.find((i) => i.ruleId === "U03")?.severity).toBe("warning");
    expect(ovRes.issues.find((i) => i.ruleId === "U04")?.severity).toBe("info");

    // >80% UPS load -> U02 warning (600W UPS with ~496W AC load = 82.7%)
    const highLoad = makeCleanMidrangeBuild();
    highLoad.ups = getPart("ups-microtek-legend-1000", "ups"); // 600W
    expect(evaluateBuild(highLoad).issues.find((i) => i.ruleId === "U02")?.severity).toBe(
      "warning",
    );

    // Low load (<50%) stepped-sine UPS + 550W PSU -> U03 info (not warning!)
    const lowLoad = makeCleanMidrangeBuild();
    lowLoad.gpu = getPart("gpu-zotac-rtx-4060-twin-edge-8g", "gpu"); // 115W -> dcPeak ~270W -> ac ~353W
    lowLoad.psu = getPart("psu-msi-mag-a550bn", "psu"); // 550W (< 750W)
    lowLoad.ups = getPart("ups-cyberpower-ut1500e", "ups"); // 900W stepped-sine -> 353 < 450 (50%)
    expect(evaluateBuild(lowLoad).issues.find((i) => i.ruleId === "U03")?.severity).toBe("info");

    // Outlet count U05 info (BX600C has 3 outlets; PC + 3 monitors = 4 devices)
    const outlets = makeCleanMidrangeBuild();
    outlets.ups = getPart("ups-apc-bx600c-in", "ups");
    outlets.monitor = [{ part: getPart("mon-benq-gw2490", "monitor"), qty: 3 }];
    expect(evaluateBuild(outlets).issues.find((i) => i.ruleId === "U05")?.severity).toBe("info");

    // Null UPS watts -> U01 unverified
    const unvUps = makeCleanMidrangeBuild();
    unvUps.ups = getPart("ups-apc-bx600c-in", "ups");
    unvUps.ups.specs.watts = null;
    expect(evaluateBuild(unvUps).issues.find((i) => i.ruleId === "U01")?.severity).toBe(
      "unverified",
    );
  });
});
