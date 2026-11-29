import type { PartByCategory, PsuEfficiency } from "@rig/schema";
import type { PowerSummary, ResolvedBuild, UpsSummary } from "./types.ts";

export const PSU_EFFICIENCY_MAP: Record<PsuEfficiency, number> = {
  titanium: 0.92,
  platinum: 0.9,
  gold: 0.88,
  silver: 0.86,
  bronze: 0.85,
  white: 0.8,
  none: 0.75,
};

export const DEFAULT_PSU_EFFICIENCY = 0.82;
export const DEFAULT_MONITOR_W = 35;

export function ceilTo50(watts: number): number {
  if (watts <= 0) return 0;
  return Math.ceil(watts / 50) * 50;
}

export function computePowerSummary(build: ResolvedBuild): PowerSummary {
  let unverifiedPower = false;

  let cpuW = 0;
  if (build.cpu) {
    if (build.cpu.specs.peak_w !== null) {
      cpuW = build.cpu.specs.peak_w;
    } else {
      unverifiedPower = true;
    }
  }

  let gpuW = 0;
  if (build.gpu) {
    if (build.gpu.specs.tbp_w !== null) {
      gpuW = build.gpu.specs.tbp_w;
    } else {
      unverifiedPower = true;
    }
  }

  let motherboardW = 0;
  if (build.motherboard) {
    const ff = build.motherboard.specs.form_factor;
    if (ff === "Mini-ITX") motherboardW = 30;
    else if (ff === "mATX") motherboardW = 40;
    else motherboardW = 50;
  }

  let totalModules = 0;
  for (const m of build.memory) {
    totalModules += (m.part.specs.modules ?? 1) * m.qty;
  }
  const memoryW = totalModules * 5;

  let storageW = 0;
  for (const s of build.storage) {
    if (s.part.specs.interface === "nvme") {
      storageW += 8 * s.qty;
    } else if (s.part.specs.form_factor === "3_5") {
      storageW += 10 * s.qty;
    } else {
      storageW += 5 * s.qty;
    }
  }

  const hasCoreComponents = Boolean(
    build.cpu || build.motherboard || build.gpu || build.case || build.cpu_cooler,
  );
  const aioPumpW = build.cpu_cooler?.specs.type === "aio" ? 8 : 0;
  const fanCount = hasCoreComponents ? Math.max(build.case?.specs.included_fans ?? 2, 2) : 0;
  const coolingAndFansW = aioPumpW + 3 * fanCount;

  const dcPeakW = Math.ceil(cpuW + gpuW + motherboardW + memoryW + storageW + coolingAndFansW);
  const recommendedPsuW = ceilTo50(dcPeakW * 1.3);

  const psuWattageW = build.psu?.specs.wattage_w ?? null;
  let headroomPct: number | null = null;
  if (psuWattageW !== null && psuWattageW > 0) {
    headroomPct = Math.round(((psuWattageW - dcPeakW) / psuWattageW) * 100);
  }

  return {
    dcPeakW,
    recommendedPsuW,
    psuWattageW,
    headroomPct,
    breakdown: {
      cpuW,
      gpuW,
      motherboardW,
      memoryW,
      storageW,
      coolingAndFansW,
    },
    unverifiedPower,
  };
}

export function computeUpsSummary(
  build: ResolvedBuild,
  power: PowerSummary,
  upsCatalog?: readonly PartByCategory<"ups">[],
): UpsSummary | undefined {
  if (power.dcPeakW === 0 && !build.ups && build.monitor.length === 0) {
    return undefined;
  }

  const effKey = build.psu?.specs.efficiency ?? null;
  const psuEfficiency = effKey ? PSU_EFFICIENCY_MAP[effKey] : DEFAULT_PSU_EFFICIENCY;

  let monitorW = 0;
  if (build.monitor.length > 0) {
    for (const m of build.monitor) {
      monitorW += (m.part.specs.max_w ?? DEFAULT_MONITOR_W) * m.qty;
    }
  } else {
    monitorW = DEFAULT_MONITOR_W;
  }

  const acPeakW = Math.ceil(power.dcPeakW / psuEfficiency) + monitorW;
  const acTypicalW = Math.max(1, 0.6 * acPeakW);
  const fallbackVA = Math.ceil(acPeakW / 0.6);

  const selectedUpsWatts = build.ups?.specs.watts ?? null;
  let runtimeRangeMin: [number, number] | null = null;
  let runtimeLabel: string | null = null;

  const bat = build.ups?.specs.battery;
  if (bat && acPeakW > 0) {
    const batteryWh = bat.voltage_v * bat.ah * bat.count;
    const runtimeMin = ((batteryWh * 0.7) / acTypicalW) * 60;
    const low = Math.max(1, Math.floor(0.7 * runtimeMin));
    const high = Math.max(low + 1, Math.ceil(1.1 * runtimeMin));
    runtimeRangeMin = [low, high];
    runtimeLabel = `≈ ${low}–${high} min · for safe shutdown`;
  }

  const recommendedUpsIds: string[] = [];
  if (upsCatalog && upsCatalog.length > 0 && acPeakW > 0) {
    const requiredWatts = acPeakW * 1.25;
    const preferPureSine = (build.psu?.specs.wattage_w ?? 0) >= 750;
    const eligible = upsCatalog
      .filter((u) => u.specs.watts !== null && u.specs.watts >= requiredWatts)
      .sort((a, b) => {
        const aPure = a.specs.waveform === "pure_sine" ? 0 : 1;
        const bPure = b.specs.waveform === "pure_sine" ? 0 : 1;
        if (preferPureSine && aPure !== bPure) return aPure - bPure;
        const aw = a.specs.watts ?? Number.POSITIVE_INFINITY;
        const bw = b.specs.watts ?? Number.POSITIVE_INFINITY;
        if (aw !== bw) return aw - bw;
        return a.id.localeCompare(b.id);
      });
    for (const u of eligible.slice(0, 3)) {
      recommendedUpsIds.push(u.id);
    }
  }

  return {
    acPeakW,
    acTypicalW: Math.round(acTypicalW),
    psuEfficiency,
    monitorW,
    fallbackVA,
    selectedUpsWatts,
    recommendedUpsIds,
    runtimeRangeMin,
    runtimeLabel,
  };
}
