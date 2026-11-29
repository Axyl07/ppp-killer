import type { Issue, PowerSummary, ResolvedBuild, UpsSummary } from "../types.ts";

function epsRequiredCount(eps: "8" | "8+4" | "8+8"): number {
  return eps === "8" ? 1 : 2;
}

export function checkPowerUpsRules(
  build: ResolvedBuild,
  power: PowerSummary,
  upsSummary: UpsSummary | undefined,
): Issue[] {
  const issues: Issue[] = [];
  const { psu, gpu, motherboard, ups, monitor } = build;

  // P01 / P02 (primary): PSU wattage vs dcPeakW
  if (psu) {
    if (psu.specs.wattage_w === null || power.unverifiedPower) {
      issues.push({
        ruleId: "P01",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["psu"],
        title: "PSU wattage adequacy unverified",
        detail: "PSU wattage or CPU/GPU peak power specification is missing.",
        fixes: [],
      });
    } else if (power.dcPeakW > psu.specs.wattage_w) {
      issues.push({
        ruleId: "P01",
        ruleClass: "primary",
        severity: "error",
        slots: ["psu"],
        title: `PSU underpowered (${power.dcPeakW} W peak > ${psu.specs.wattage_w} W rated)`,
        detail: `Estimated system peak draw is ${power.dcPeakW} W, exceeding ${psu.name}'s ${psu.specs.wattage_w} W rating. Recommended minimum: ${power.recommendedPsuW} W.`,
        values: { required: power.dcPeakW, available: psu.specs.wattage_w, unit: "W" },
        fixes: [
          {
            kind: "filter",
            category: "psu",
            label: `Show PSUs >= ${power.recommendedPsuW} W`,
            constraint: { field: "wattage_w", op: "gte", value: power.recommendedPsuW },
          },
        ],
      });
    } else if (power.dcPeakW > 0.8 * psu.specs.wattage_w) {
      issues.push({
        ruleId: "P02",
        ruleClass: "primary",
        severity: "warning",
        slots: ["psu"],
        title: `Low PSU headroom (${power.headroomPct ?? 0}% remaining)`,
        detail: `Estimated peak load (${power.dcPeakW} W) exceeds 80% of ${psu.name}'s ${psu.specs.wattage_w} W capacity. Consider ${power.recommendedPsuW} W for quieter operation and transient headroom.`,
        values: { required: power.dcPeakW, available: psu.specs.wattage_w, unit: "W" },
        fixes: [
          {
            kind: "filter",
            category: "psu",
            label: `Show PSUs >= ${power.recommendedPsuW} W`,
            constraint: { field: "wattage_w", op: "gte", value: power.recommendedPsuW },
          },
        ],
      });
    }

    // P03 (primary): GPU power connectors
    if (gpu) {
      const conns = gpu.specs.power_connectors;
      const psuConns = psu.specs.connectors;
      if (conns === null || psuConns === null) {
        issues.push({
          ruleId: "P03",
          ruleClass: "primary",
          severity: "unverified",
          slots: ["gpu", "psu"],
          title: "GPU power connector compatibility unverified",
          detail: "GPU required power connectors or PSU cable count is missing.",
          fixes: [],
        });
      } else {
        const needs12v = conns.filter((c) => c.type === "12V-2x6").reduce((s, c) => s + c.count, 0);
        const needs8pin = conns
          .filter((c) => c.type === "8pin" || c.type === "6pin")
          .reduce((s, c) => s + c.count, 0);

        if (needs12v > 0) {
          if (psuConns.v12_2x6 >= needs12v) {
            // Native 12V-2x6 supported: OK
          } else {
            const neededAdapterPins = gpu.specs.adapter_8pin_count ?? 2 * needs12v;
            if (psuConns.pcie_8pin >= neededAdapterPins) {
              issues.push({
                ruleId: "P03",
                ruleClass: "primary",
                severity: "info",
                slots: ["gpu", "psu"],
                title: "Use bundled 12V-2x6 PCIe adapter",
                detail: `${psu.name} lacks a native 12V-2x6 cable, but provides ${psuConns.pcie_8pin} PCIe 8-pin connectors (${neededAdapterPins} needed for ${gpu.name}'s bundled adapter).`,
                fixes: [],
              });
            } else {
              issues.push({
                ruleId: "P03",
                ruleClass: "primary",
                severity: "error",
                slots: ["gpu", "psu"],
                title: "Insufficient PCIe power connectors for GPU",
                detail: `${gpu.name} requires a native 12V-2x6 cable or ${neededAdapterPins} PCIe 8-pin connectors via adapter, but ${psu.name} only has ${psuConns.pcie_8pin}.`,
                values: {
                  required: neededAdapterPins,
                  available: psuConns.pcie_8pin,
                  unit: "count",
                },
                fixes: [
                  {
                    kind: "filter",
                    category: "psu",
                    label: "Show ATX 3.0 / 3.1 PSUs with 12V-2x6",
                    constraint: { field: "atx_version", op: "in", value: ["3.0", "3.1"] },
                  },
                ],
              });
            }
          }
        } else if (needs8pin > psuConns.pcie_8pin) {
          issues.push({
            ruleId: "P03",
            ruleClass: "primary",
            severity: "error",
            slots: ["gpu", "psu"],
            title: `Insufficient PCIe 8-pin connectors (${psuConns.pcie_8pin} < ${needs8pin})`,
            detail: `${gpu.name} requires ${needs8pin} PCIe power connectors, but ${psu.name} only provides ${psuConns.pcie_8pin}.`,
            values: { required: needs8pin, available: psuConns.pcie_8pin, unit: "count" },
            fixes: [
              {
                kind: "filter",
                category: "psu",
                label: `Show PSUs with ${needs8pin}+ PCIe 8-pin`,
                constraint: { field: "connectors.pcie_8pin", op: "gte", value: needs8pin },
              },
            ],
          });
        }
      }
    }

    // P04 (secondary): Motherboard EPS connectors
    if (motherboard?.specs.eps_required && psu.specs.connectors) {
      const neededEps = epsRequiredCount(motherboard.specs.eps_required);
      if (psu.specs.connectors.eps_8pin < neededEps) {
        issues.push({
          ruleId: "P04",
          ruleClass: "secondary",
          severity: "warning",
          slots: ["motherboard", "psu"],
          title: `Motherboard has ${motherboard.specs.eps_required} EPS header; PSU has ${psu.specs.connectors.eps_8pin} EPS cable`,
          detail: `${motherboard.name} will typically boot on a single 8-pin EPS connector, but high-TDP CPUs or overclocking benefit from a PSU with 2 EPS cables.`,
          values: { required: neededEps, available: psu.specs.connectors.eps_8pin, unit: "count" },
          fixes: [],
        });
      }
    }

    // P05 (secondary): High-TBP GPU on ATX 2.x PSU transient spikes
    if (
      gpu?.specs.tbp_w !== null &&
      (gpu?.specs.tbp_w ?? 0) >= 300 &&
      psu.specs.atx_version === "2.x"
    ) {
      issues.push({
        ruleId: "P05",
        ruleClass: "secondary",
        severity: "info",
        slots: ["gpu", "psu"],
        title: "ATX 3.0 / 3.1 PSU recommended for 300 W+ GPU transients",
        detail: `${gpu?.name} (${gpu?.specs.tbp_w} W TBP) can draw brief transient power spikes; ATX 3.0/3.1 units handle these more reliably than ATX 2.x units.`,
        fixes: [],
      });
    }
  }

  // U01–U05: UPS real-wattage, Active-PFC waveform, runtime & outlets
  if (ups && upsSummary) {
    const upsWatts = ups.specs.watts;
    if (upsWatts === null || power.unverifiedPower) {
      issues.push({
        ruleId: "U01",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["ups"],
        title: "UPS wattage capacity unverified",
        detail: `UPS real-watt rating or system power is missing. Estimated AC peak load is ${upsSummary.acPeakW} W (fallback minimum ~${upsSummary.fallbackVA} VA).`,
        fixes: [],
      });
    } else if (upsSummary.acPeakW > upsWatts) {
      issues.push({
        ruleId: "U01",
        ruleClass: "primary",
        severity: "error",
        slots: ["ups"],
        title: `UPS will overload on battery (${upsSummary.acPeakW} W AC > ${upsWatts} W rated)`,
        detail: `Estimated AC wall draw (${upsSummary.acPeakW} W incl. PSU efficiency and monitor) exceeds ${ups.name}'s ${upsWatts} W real output capacity.`,
        values: { required: upsSummary.acPeakW, available: upsWatts, unit: "W" },
        fixes: [
          {
            kind: "filter",
            category: "ups",
            label: `Show UPS units >= ${Math.ceil(upsSummary.acPeakW * 1.25)} W`,
            constraint: { field: "watts", op: "gte", value: Math.ceil(upsSummary.acPeakW * 1.25) },
          },
        ],
      });
    } else if (upsSummary.acPeakW > 0.8 * upsWatts) {
      issues.push({
        ruleId: "U02",
        ruleClass: "primary",
        severity: "warning",
        slots: ["ups"],
        title: `UPS operating above 80% rated load (${upsSummary.acPeakW} W / ${upsWatts} W)`,
        detail: `High load leaves minimal transfer margin and very brief backup time on ${ups.name}.`,
        values: { required: upsSummary.acPeakW, available: upsWatts, unit: "W" },
        fixes: [
          {
            kind: "filter",
            category: "ups",
            label: `Show UPS units >= ${Math.ceil(upsSummary.acPeakW * 1.25)} W`,
            constraint: { field: "watts", op: "gte", value: Math.ceil(upsSummary.acPeakW * 1.25) },
          },
        ],
      });
    }

    // U03 (secondary): Stepped-sine UPS + Active-PFC PSU
    const activePfc = psu ? psu.specs.active_pfc !== false : true;
    if (ups.specs.waveform === "stepped_sine" && activePfc) {
      const highRisk =
        (upsWatts !== null && upsSummary.acPeakW > 0.5 * upsWatts) ||
        (psu?.specs.wattage_w ?? 0) >= 750;
      issues.push({
        ruleId: "U03",
        ruleClass: "secondary",
        severity: highRisk ? "warning" : "info",
        slots: psu ? ["ups", "psu"] : ["ups"],
        title: highRisk
          ? "Stepped-sine UPS may trip with Active-PFC PSU under load"
          : "Stepped-sine waveform note with Active-PFC PSU",
        detail: highRisk
          ? `${ups.name} outputs a simulated/stepped sine wave. High-wattage (750 W+) or heavily loaded Active-PFC PSUs may shut down during mains-to-battery switchover; a pure sine wave UPS is recommended.`
          : `${ups.name} uses a simulated/stepped sine wave; at moderate load (<50%) most Active-PFC PSUs transfer cleanly, though pure sine wave units offer better margin.`,
        fixes: highRisk
          ? [
              {
                kind: "filter",
                category: "ups",
                label: "Show Pure Sine Wave UPS units",
                constraint: { field: "waveform", op: "eq", value: "pure_sine" },
              },
            ]
          : [],
      });
    }

    // U04 (secondary): Runtime estimate range
    if (upsSummary.runtimeLabel) {
      issues.push({
        ruleId: "U04",
        ruleClass: "secondary",
        severity: "info",
        slots: ["ups"],
        title: `Estimated UPS runtime: ${upsSummary.runtimeLabel}`,
        detail: `Based on ~${upsSummary.acTypicalW} W typical AC load (60% of ${upsSummary.acPeakW} W peak) and ${ups.name}'s battery capacity.`,
        fixes: [],
      });
    }

    // U05 (secondary): Outlet count vs PC + monitors
    if (ups.specs.outlets) {
      const totalOutlets = ups.specs.outlets.indian_5a + ups.specs.outlets.iec;
      const monitorCount = monitor.reduce((s, m) => s + m.qty, 0);
      const devicesNeeded = 1 + monitorCount;
      if (devicesNeeded > totalOutlets) {
        issues.push({
          ruleId: "U05",
          ruleClass: "secondary",
          severity: "info",
          slots: ["ups", "monitor"],
          title: `UPS outlets (${totalOutlets}) fewer than PC + monitors (${devicesNeeded})`,
          detail: `${ups.name} provides ${totalOutlets} backup outlets; you have ${devicesNeeded} devices (PC + ${monitorCount} monitor${monitorCount === 1 ? "" : "s"}).`,
          values: { required: devicesNeeded, available: totalOutlets, unit: "count" },
          fixes: [],
        });
      }
    }
  }

  return issues;
}
