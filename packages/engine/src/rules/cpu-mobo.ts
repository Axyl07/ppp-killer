import type { Issue, ResolvedBuild } from "../types.ts";

export function checkCpuMoboRules(build: ResolvedBuild): Issue[] {
  const issues: Issue[] = [];
  const { cpu, motherboard, gpu } = build;

  // C01 (primary): CPU <-> Motherboard socket
  if (cpu && motherboard) {
    if (cpu.specs.socket === null || motherboard.specs.socket === null) {
      issues.push({
        ruleId: "C01",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["cpu", "motherboard"],
        title: "CPU and motherboard socket unverified",
        detail: "Socket specification is missing on the selected CPU or motherboard.",
        fixes: [],
      });
    } else if (cpu.specs.socket !== motherboard.specs.socket) {
      issues.push({
        ruleId: "C01",
        ruleClass: "primary",
        severity: "error",
        slots: ["cpu", "motherboard"],
        title: `Socket mismatch (${cpu.specs.socket} CPU on ${motherboard.specs.socket} board)`,
        detail: `${cpu.name} requires a ${cpu.specs.socket} motherboard, but ${motherboard.name} uses ${motherboard.specs.socket}.`,
        fixes: [
          {
            kind: "filter",
            category: "motherboard",
            label: `Show ${cpu.specs.socket} motherboards`,
            constraint: { field: "socket", op: "eq", value: cpu.specs.socket },
          },
          {
            kind: "filter",
            category: "cpu",
            label: `Show ${motherboard.specs.socket} CPUs`,
            constraint: { field: "socket", op: "eq", value: motherboard.specs.socket },
          },
        ],
      });
    } else {
      // C02 (secondary): BIOS support when sockets match
      const family = cpu.specs.family;
      const support = motherboard.specs.cpu_support;
      if (family && support && support.length > 0) {
        const entry = support.find((s) => s.family === family);
        if (!entry) {
          issues.push({
            ruleId: "C02",
            ruleClass: "secondary",
            severity: "unverified",
            slots: ["cpu", "motherboard"],
            title: `BIOS support for ${family} not listed`,
            detail: `${motherboard.name} does not list ${family} in its documented CPU support table; verify BIOS compatibility with the manufacturer.`,
            fixes: [],
          });
        } else if (!entry.out_of_box) {
          const flashbackNote = motherboard.specs.bios_flashback
            ? "This board includes BIOS Flashback, so you can update BIOS via USB without an older CPU."
            : "This board lacks BIOS Flashback; you may need an already-supported CPU or retailer BIOS update before first boot.";
          issues.push({
            ruleId: "C02",
            ruleClass: "secondary",
            severity: "warning",
            slots: ["cpu", "motherboard"],
            title: `BIOS update may be required for ${family}`,
            detail: `${motherboard.name} may require BIOS ${entry.min_bios ?? "update"} for ${cpu.name}. ${flashbackNote}`,
            fixes: [],
          });
        }
      }
    }
  }

  // C03 (primary): CPU without iGPU and no discrete GPU
  if (cpu && !gpu) {
    if (cpu.specs.igpu === null) {
      issues.push({
        ruleId: "C03",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["cpu", "gpu"],
        title: "Integrated graphics status unverified",
        detail: `${cpu.name} has no documented integrated graphics flag; verify whether a discrete GPU is required.`,
        fixes: [],
      });
    } else if (!cpu.specs.igpu) {
      issues.push({
        ruleId: "C03",
        ruleClass: "primary",
        severity: "warning",
        slots: ["cpu", "gpu"],
        title: "No display output without a graphics card",
        detail: `${cpu.name} does not include integrated graphics. Add a discrete graphics card or choose a CPU with integrated graphics.`,
        fixes: [
          {
            kind: "filter",
            category: "gpu",
            label: "Choose a graphics card",
            constraint: { field: "vram_gb", op: "gte", value: 8 },
          },
          {
            kind: "filter",
            category: "cpu",
            label: "Show CPUs with iGPU",
            constraint: { field: "igpu", op: "eq", value: true },
          },
        ],
      });
    }
  }

  return issues;
}
