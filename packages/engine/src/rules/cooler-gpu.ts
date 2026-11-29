import type { Issue, RadiatorPosition, ResolvedBuild } from "../types.ts";

const RADIATOR_PRIORITY: readonly RadiatorPosition[] = ["top", "front", "side", "rear"];
const DEFAULT_RAD_THICKNESS_MM = 27;
const DEFAULT_FAN_THICKNESS_MM = 25;

export interface CoolerGpuResult {
  issues: Issue[];
  radiatorPlacement?: RadiatorPosition;
}

function getEffectiveGpuClearance(
  build: ResolvedBuild,
  radPlacement: RadiatorPosition | undefined,
): number | null {
  const pcCase = build.case;
  if (!pcCase || pcCase.specs.max_gpu_length_mm === null) return null;

  if (radPlacement === "front" && build.cpu_cooler?.specs.type === "aio") {
    if (pcCase.specs.max_gpu_length_front_rad_mm !== null) {
      return pcCase.specs.max_gpu_length_front_rad_mm;
    }
    const radThick = build.cpu_cooler.specs.radiator_thickness_mm ?? DEFAULT_RAD_THICKNESS_MM;
    const fanThick = build.cpu_cooler.specs.fan_thickness_mm ?? DEFAULT_FAN_THICKNESS_MM;
    return Math.max(0, pcCase.specs.max_gpu_length_mm - radThick - fanThick);
  }

  return pcCase.specs.max_gpu_length_mm;
}

export function checkCoolerGpuRules(build: ResolvedBuild): CoolerGpuResult {
  const issues: Issue[] = [];
  const { cpu, cpu_cooler: cooler, case: pcCase, gpu, memory } = build;

  // K09 (primary): missing cooler when CPU has no bundled cooler
  if (cpu && !cooler) {
    if (cpu.specs.bundled_cooler === null) {
      issues.push({
        ruleId: "K09",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["cpu", "cpu_cooler"],
        title: "Stock cooler inclusion unverified",
        detail: `${cpu.name} does not document whether a stock cooler is included.`,
        fixes: [],
      });
    } else if (!cpu.specs.bundled_cooler) {
      issues.push({
        ruleId: "K09",
        ruleClass: "primary",
        severity: "warning",
        slots: ["cpu", "cpu_cooler"],
        title: "CPU cooler required",
        detail: `${cpu.name} does not include a stock cooler in the box. Select an air or AIO cooler.`,
        fixes: [
          {
            kind: "filter",
            category: "cpu_cooler",
            label: cpu.specs.socket ? `Show ${cpu.specs.socket} coolers` : "Choose a CPU cooler",
            constraint: cpu.specs.socket
              ? { field: "sockets", op: "includes", value: cpu.specs.socket }
              : { field: "rated_tdp_w", op: "gte", value: 150 },
          },
        ],
      });
    } else if (cpu.specs.peak_w !== null && cpu.specs.peak_w > 120) {
      // K08 (secondary): bundled cooler with high peak draw CPU
      issues.push({
        ruleId: "K08",
        ruleClass: "secondary",
        severity: "warning",
        slots: ["cpu", "cpu_cooler"],
        title: "Stock cooler may limit boost on high-power CPU",
        detail: `${cpu.name} peaks at ${cpu.specs.peak_w} W; an aftermarket tower cooler is recommended over the bundled cooler.`,
        fixes: [],
      });
    }
  }

  // K01 (primary): CPU socket <-> cooler mounting support
  if (cpu && cooler) {
    if (cpu.specs.socket === null || cooler.specs.sockets === null) {
      issues.push({
        ruleId: "K01",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["cpu", "cpu_cooler"],
        title: "Cooler socket mounting support unverified",
        detail: "CPU socket or cooler socket support list is missing.",
        fixes: [],
      });
    } else if (!cooler.specs.sockets.includes(cpu.specs.socket)) {
      issues.push({
        ruleId: "K01",
        ruleClass: "primary",
        severity: "error",
        slots: ["cpu", "cpu_cooler"],
        title: `Cooler does not support ${cpu.specs.socket}`,
        detail: `${cooler.name} supports ${cooler.specs.sockets.join(", ")}, not ${cpu.specs.socket} (${cpu.name}).`,
        fixes: [
          {
            kind: "filter",
            category: "cpu_cooler",
            label: `Show ${cpu.specs.socket} coolers`,
            constraint: { field: "sockets", op: "includes", value: cpu.specs.socket },
          },
        ],
      });
    }

    // K08 (secondary): cooler rated TDP vs CPU peak W
    if (
      cooler.specs.rated_tdp_w !== null &&
      cpu.specs.peak_w !== null &&
      cooler.specs.rated_tdp_w < 0.9 * cpu.specs.peak_w
    ) {
      issues.push({
        ruleId: "K08",
        ruleClass: "secondary",
        severity: "warning",
        slots: ["cpu", "cpu_cooler"],
        title: "Cooler thermal headroom is low for CPU peak draw",
        detail: `${cooler.name} is rated for ${cooler.specs.rated_tdp_w} W while ${cpu.name} peaks at ${cpu.specs.peak_w} W (vendor TDP ratings aren't standardized).`,
        values: { required: cpu.specs.peak_w, available: cooler.specs.rated_tdp_w, unit: "W" },
        fixes: [],
      });
    }
  }

  // K04 (secondary): RAM heatsink height vs air cooler clearance
  if (cooler?.specs.type === "air" && cooler.specs.max_ram_height_mm !== null) {
    for (const mem of memory) {
      const ramH = mem.part.specs.height_mm;
      if (ramH !== null && ramH > cooler.specs.max_ram_height_mm) {
        issues.push({
          ruleId: "K04",
          ruleClass: "secondary",
          severity: "warning",
          slots: ["memory", "cpu_cooler"],
          title: `RAM height (${ramH} mm) exceeds cooler clearance (${cooler.specs.max_ram_height_mm} mm)`,
          detail: `${mem.part.name} (${ramH} mm) is taller than ${cooler.name}'s ${cooler.specs.max_ram_height_mm} mm RAM clearance; you may need to raise the front fan (which increases cooler height).`,
          values: { required: ramH, available: cooler.specs.max_ram_height_mm, unit: "mm" },
          fixes: [],
        });
        break;
      }
    }
  }

  // Air cooler height (K02/K03) & AIO radiator placement solver (K05)
  let radiatorPlacement: RadiatorPosition | undefined;

  if (cooler && pcCase) {
    if (cooler.specs.type === null) {
      issues.push({
        ruleId: "K02",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["cpu_cooler", "case"],
        title: "Cooler type unverified",
        detail: `${cooler.name} does not specify whether it is an air or AIO cooler.`,
        fixes: [],
      });
    } else if (cooler.specs.type === "air") {
      const h = cooler.specs.height_mm;
      const maxH = pcCase.specs.max_cooler_height_mm;
      if (h === null || maxH === null) {
        issues.push({
          ruleId: "K02",
          ruleClass: "primary",
          severity: "unverified",
          slots: ["cpu_cooler", "case"],
          title: "Air cooler height clearance unverified",
          detail: "Air cooler height or case max CPU cooler height is missing.",
          fixes: [],
        });
      } else if (h > maxH) {
        issues.push({
          ruleId: "K02",
          ruleClass: "primary",
          severity: "error",
          slots: ["cpu_cooler", "case"],
          title: `Air cooler too tall for case (${h} mm > ${maxH} mm)`,
          detail: `${cooler.name} is ${h} mm tall, exceeding ${pcCase.name}'s ${maxH} mm max CPU cooler clearance.`,
          values: { required: h, available: maxH, unit: "mm" },
          fixes: [
            {
              kind: "filter",
              category: "cpu_cooler",
              label: `Show coolers <= ${maxH} mm`,
              constraint: { field: "height_mm", op: "lte", value: maxH },
            },
            {
              kind: "filter",
              category: "case",
              label: `Show cases with >= ${h} mm cooler clearance`,
              constraint: { field: "max_cooler_height_mm", op: "gte", value: h },
            },
          ],
        });
      } else if (maxH - h < 5) {
        issues.push({
          ruleId: "K03",
          ruleClass: "secondary",
          severity: "info",
          slots: ["cpu_cooler", "case"],
          title: `Tight air cooler clearance (${maxH - h} mm margin)`,
          detail: `${cooler.name} (${h} mm) fits ${pcCase.name} (${maxH} mm max) with ${maxH - h} mm to spare.`,
          values: { required: h, available: maxH, unit: "mm" },
          fixes: [],
        });
      }
    } else if (cooler.specs.type === "aio") {
      const rad = cooler.specs.radiator_mm;
      const support = pcCase.specs.radiator_support;
      if (rad === null || support === null) {
        issues.push({
          ruleId: "K05",
          ruleClass: "primary",
          severity: "unverified",
          slots: ["cpu_cooler", "case"],
          title: "AIO radiator mount compatibility unverified",
          detail: "AIO radiator size or case radiator mount specifications are missing.",
          fixes: [],
        });
      } else {
        const validPositions = RADIATOR_PRIORITY.filter((pos) => support[pos].includes(rad));
        if (validPositions.length === 0) {
          issues.push({
            ruleId: "K05",
            ruleClass: "primary",
            severity: "error",
            slots: ["cpu_cooler", "case"],
            title: `${pcCase.name} cannot mount a ${rad} mm radiator`,
            detail: `None of ${pcCase.name}'s radiator mounts support a ${rad} mm AIO (${cooler.name}).`,
            values: { required: rad, available: 0, unit: "mm" },
            fixes: [
              {
                kind: "filter",
                category: "case",
                label: `Show cases supporting ${rad} mm AIO`,
                constraint: { field: "radiator_support", op: "includes", value: rad },
              },
              {
                kind: "filter",
                category: "cpu_cooler",
                label: "Show compatible coolers",
                constraint: { field: "type", op: "eq", value: "air" },
              },
            ],
          });
        } else {
          // Pick first supported position where GPU length also passes (top -> front -> side -> rear)
          const gpuLen = gpu?.specs.length_mm ?? null;
          const nonConflicting = validPositions.find((pos) => {
            if (gpuLen === null) return true;
            const clearance = getEffectiveGpuClearance(build, pos);
            return clearance === null || gpuLen <= clearance;
          });
          radiatorPlacement = nonConflicting ?? validPositions[0];
        }
      }
    }
  }

  // G01–G04: GPU <-> Case clearances (incorporating front radiator placement)
  if (gpu && pcCase) {
    const gpuLen = gpu.specs.length_mm;
    const effectiveMaxLen = getEffectiveGpuClearance(build, radiatorPlacement);

    if (gpuLen === null || effectiveMaxLen === null) {
      issues.push({
        ruleId: "G01",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["gpu", "case"],
        title: "GPU length clearance unverified",
        detail: "GPU length or case max GPU length is missing. Verify dimensions before buying.",
        fixes: [],
      });
    } else if (gpuLen > effectiveMaxLen) {
      const frontRadNote =
        radiatorPlacement === "front" && cooler?.specs.radiator_mm
          ? ` with front-mounted ${cooler.specs.radiator_mm} mm radiator (${pcCase.specs.max_gpu_length_mm} mm without front rad)`
          : "";
      issues.push({
        ruleId: "G01",
        ruleClass: "primary",
        severity: "error",
        slots: radiatorPlacement === "front" ? ["gpu", "case", "cpu_cooler"] : ["gpu", "case"],
        title: `GPU too long for case (${gpuLen} mm > ${effectiveMaxLen} mm)`,
        detail: `${gpu.name} is ${gpuLen} mm long, exceeding ${pcCase.name}'s ${effectiveMaxLen} mm clearance${frontRadNote}.`,
        values: { required: gpuLen, available: effectiveMaxLen, unit: "mm" },
        fixes: [
          {
            kind: "filter",
            category: "gpu",
            label: `Show GPUs <= ${effectiveMaxLen} mm`,
            constraint: { field: "length_mm", op: "lte", value: effectiveMaxLen },
          },
          {
            kind: "filter",
            category: "case",
            label: `Show cases supporting >= ${gpuLen} mm GPU`,
            constraint: { field: "max_gpu_length_mm", op: "gte", value: gpuLen },
          },
        ],
      });
    } else if (effectiveMaxLen - gpuLen < 10) {
      issues.push({
        ruleId: "G02",
        ruleClass: "secondary",
        severity: "info",
        slots: ["gpu", "case"],
        title: `Tight GPU length clearance (${effectiveMaxLen - gpuLen} mm margin)`,
        detail: `${gpu.name} (${gpuLen} mm) leaves ${effectiveMaxLen - gpuLen} mm in ${pcCase.name} (${effectiveMaxLen} mm max).`,
        values: { required: gpuLen, available: effectiveMaxLen, unit: "mm" },
        fixes: [],
      });
    }

    // G03 (secondary): GPU slot thickness vs case max GPU slots
    if (
      gpu.specs.slots !== null &&
      pcCase.specs.max_gpu_slots !== null &&
      gpu.specs.slots > pcCase.specs.max_gpu_slots
    ) {
      issues.push({
        ruleId: "G03",
        ruleClass: "secondary",
        severity: "error",
        slots: ["gpu", "case"],
        title: `GPU too thick for case (${gpu.specs.slots} slots > ${pcCase.specs.max_gpu_slots} max)`,
        detail: `${gpu.name} occupies ${gpu.specs.slots} expansion slots, exceeding ${pcCase.name}'s ${pcCase.specs.max_gpu_slots}-slot GPU clearance.`,
        values: { required: gpu.specs.slots, available: pcCase.specs.max_gpu_slots, unit: "slots" },
        fixes: [
          {
            kind: "filter",
            category: "gpu",
            label: `Show GPUs <= ${pcCase.specs.max_gpu_slots} slots`,
            constraint: { field: "slots", op: "lte", value: pcCase.specs.max_gpu_slots },
          },
        ],
      });
    }

    // G04 (secondary): GPU height vs case max GPU height
    if (
      gpu.specs.height_mm !== null &&
      pcCase.specs.max_gpu_height_mm !== null &&
      gpu.specs.height_mm > pcCase.specs.max_gpu_height_mm
    ) {
      issues.push({
        ruleId: "G04",
        ruleClass: "secondary",
        severity: "warning",
        slots: ["gpu", "case"],
        title: `GPU height (${gpu.specs.height_mm} mm) may contact side panel`,
        detail: `${gpu.name} is ${gpu.specs.height_mm} mm tall, exceeding ${pcCase.name}'s ${pcCase.specs.max_gpu_height_mm} mm clearance once power cables are attached.`,
        values: {
          required: gpu.specs.height_mm,
          available: pcCase.specs.max_gpu_height_mm,
          unit: "mm",
        },
        fixes: [],
      });
    }
  }

  return { issues, radiatorPlacement };
}
