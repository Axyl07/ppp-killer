import type { Issue, ResolvedBuild } from "../types.ts";

export function checkMemoryRules(build: ResolvedBuild): Issue[] {
  const issues: Issue[] = [];
  const { cpu, motherboard, memory } = build;
  if (memory.length === 0) return issues;

  // M01 (primary): DDR4 vs DDR5 against motherboard and CPU
  for (const entry of memory) {
    const kit = entry.part;
    const memType = kit.specs.type;

    if (motherboard) {
      if (memType === null || motherboard.specs.memory_type === null) {
        issues.push({
          ruleId: "M01",
          ruleClass: "primary",
          severity: "unverified",
          slots: ["memory", "motherboard"],
          title: "Memory generation unverified",
          detail: "DDR4/DDR5 type is missing on the selected memory kit or motherboard.",
          fixes: [],
        });
      } else if (memType !== motherboard.specs.memory_type) {
        issues.push({
          ruleId: "M01",
          ruleClass: "primary",
          severity: "error",
          slots: ["memory", "motherboard"],
          title: `Memory type mismatch (${memType} kit on ${motherboard.specs.memory_type} board)`,
          detail: `${kit.name} is ${memType}, which does not fit ${motherboard.name} (${motherboard.specs.memory_type}).`,
          fixes: [
            {
              kind: "filter",
              category: "memory",
              label: `Show ${motherboard.specs.memory_type} memory`,
              constraint: { field: "type", op: "eq", value: motherboard.specs.memory_type },
            },
          ],
        });
      }
    }

    if (cpu) {
      if (memType === null || cpu.specs.memory_types === null) {
        if (!motherboard) {
          issues.push({
            ruleId: "M01",
            ruleClass: "primary",
            severity: "unverified",
            slots: ["memory", "cpu"],
            title: "CPU memory generation unverified",
            detail: "Supported memory generation is missing on the selected CPU or RAM.",
            fixes: [],
          });
        }
      } else if (!cpu.specs.memory_types.includes(memType)) {
        issues.push({
          ruleId: "M01",
          ruleClass: "primary",
          severity: "error",
          slots: ["memory", "cpu"],
          title: `${cpu.name} does not support ${memType} memory`,
          detail: `${cpu.name} supports ${cpu.specs.memory_types.join("/")}, but ${kit.name} is ${memType}.`,
          fixes: [
            {
              kind: "filter",
              category: "memory",
              label: `Show ${cpu.specs.memory_types[0]} memory`,
              constraint: { field: "type", op: "in", value: cpu.specs.memory_types },
            },
          ],
        });
      }
    }
  }

  // M02 (primary): total modules > dimm_slots
  const missingModules = memory.some((m) => m.part.specs.modules === null);
  const totalModules = memory.reduce((sum, m) => sum + (m.part.specs.modules ?? 0) * m.qty, 0);

  if (motherboard) {
    if (missingModules || motherboard.specs.dimm_slots === null) {
      issues.push({
        ruleId: "M02",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["memory", "motherboard"],
        title: "DIMM slot count unverified",
        detail: "Module count or motherboard DIMM slot count is missing.",
        fixes: [],
      });
    } else if (totalModules > motherboard.specs.dimm_slots) {
      issues.push({
        ruleId: "M02",
        ruleClass: "primary",
        severity: "error",
        slots: ["memory", "motherboard"],
        title: `Too many RAM modules (${totalModules} sticks for ${motherboard.specs.dimm_slots} slots)`,
        detail: `${motherboard.name} has ${motherboard.specs.dimm_slots} DIMM slots, but the selected memory totals ${totalModules} modules.`,
        values: { required: totalModules, available: motherboard.specs.dimm_slots, unit: "count" },
        fixes: [
          {
            kind: "filter",
            category: "motherboard",
            label: `Show motherboards with ${totalModules}+ DIMM slots`,
            constraint: { field: "dimm_slots", op: "gte", value: totalModules },
          },
        ],
      });
    }

    // M03 (primary): total capacity GB > max_memory_gb
    const missingCap = memory.some(
      (m) => m.part.specs.modules === null || m.part.specs.module_gb === null,
    );
    const totalGb = memory.reduce(
      (sum, m) => sum + (m.part.specs.modules ?? 0) * (m.part.specs.module_gb ?? 0) * m.qty,
      0,
    );
    if (missingCap || motherboard.specs.max_memory_gb === null) {
      issues.push({
        ruleId: "M03",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["memory", "motherboard"],
        title: "Maximum memory capacity unverified",
        detail: "RAM kit capacity or motherboard max memory limit is missing.",
        fixes: [],
      });
    } else if (totalGb > motherboard.specs.max_memory_gb) {
      issues.push({
        ruleId: "M03",
        ruleClass: "primary",
        severity: "error",
        slots: ["memory", "motherboard"],
        title: `Memory capacity exceeds board limit (${totalGb} GB > ${motherboard.specs.max_memory_gb} GB)`,
        detail: `${motherboard.name} supports up to ${motherboard.specs.max_memory_gb} GB, but selected memory totals ${totalGb} GB.`,
        values: { required: totalGb, available: motherboard.specs.max_memory_gb, unit: "GB" },
        fixes: [
          {
            kind: "filter",
            category: "motherboard",
            label: `Show motherboards supporting ${totalGb}+ GB`,
            constraint: { field: "max_memory_gb", op: "gte", value: totalGb },
          },
        ],
      });
    }
  }

  // M04 (secondary): kit speed > min(board max, CPU official)
  for (const entry of memory) {
    const speed = entry.part.specs.speed_mt_s;
    const type = entry.part.specs.type;
    if (speed === null || type === null) continue;

    const limits: number[] = [];
    if (motherboard?.specs.max_memory_mt_s) limits.push(motherboard.specs.max_memory_mt_s);
    const cpuOfficial = cpu?.specs.max_memory_mt_s?.[type];
    if (cpuOfficial) limits.push(cpuOfficial);

    if (limits.length > 0) {
      const minLimit = Math.min(...limits);
      if (speed > minLimit) {
        issues.push({
          ruleId: "M04",
          ruleClass: "secondary",
          severity: "info",
          slots: ["memory", "motherboard", "cpu"],
          title: `RAM speed (${speed} MT/s) exceeds official spec (${minLimit} MT/s)`,
          detail: `${entry.part.name} will run at base JEDEC speed unless XMP/EXPO is enabled in BIOS.`,
          fixes: [],
        });
        break;
      }
    }
  }

  // M05 (secondary): DDR5 with 4+ modules and speed > 5600 MT/s
  const hasDdr5Over5600 = memory.some(
    (m) => m.part.specs.type === "DDR5" && (m.part.specs.speed_mt_s ?? 0) > 5600,
  );
  if (hasDdr5Over5600 && totalModules >= 4) {
    issues.push({
      ruleId: "M05",
      ruleClass: "secondary",
      severity: "warning",
      slots: ["memory", "motherboard"],
      title: "4-stick DDR5 configuration above 5600 MT/s",
      detail:
        "Populating 4 DDR5 DIMMs above 5600 MT/s frequently requires reduced clock speeds for stability. A 2-stick kit (e.g. 2x32 GB) is more reliable.",
      fixes: [],
    });
  }

  // M06 (secondary): mixing distinct kits
  if (memory.length > 1) {
    issues.push({
      ruleId: "M06",
      ruleClass: "secondary",
      severity: "warning",
      slots: ["memory"],
      title: "Mixed memory kits selected",
      detail:
        "Combining different memory kits is not guaranteed to run at rated XMP/EXPO timings. Prefer a single matched kit.",
      fixes: [],
    });
  }

  return issues;
}
