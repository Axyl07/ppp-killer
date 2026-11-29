import {
  checkCandidate,
  computePowerSummary,
  computeUpsSummary,
  evaluateBuild,
  type ResolvedBuild,
} from "@rig/engine";
import { isOfferUsableForOptimization } from "@rig/pricing";
import { type BuildV1, formatINR, type PartByCategory, type PartCategory } from "@rig/schema";
import {
  getTargetRamGb,
  type MonitorClass,
  WORKLOAD_PROFILES,
  type WorkloadProfile,
} from "./profiles.ts";
import type {
  Explanation,
  RecommenderPart,
  RecommenderSnapshot,
  RecommendInput,
  SolveResult,
} from "./types.ts";

interface PricedPart<C extends PartCategory = PartCategory> {
  part: PartByCategory<C>;
  priceInr: number;
}

interface BuiltCandidate {
  resolved: ResolvedBuild;
  prices: Map<string, number>;
  totalInr: number;
  coreScore: number;
  upgradeScore: number;
  score: number;
}

interface CpuPlatformBase {
  motherboard: PartByCategory<"motherboard">;
  memory: PartByCategory<"memory">;
  storage: PartByCategory<"storage">;
  cooler?: PartByCategory<"cpu_cooler">;
  baseCost: number;
}

const PSU_EFFICIENCY_RANK: Record<string, number> = {
  none: 0,
  white: 1,
  bronze: 2,
  silver: 3,
  gold: 4,
  platinum: 5,
  titanium: 6,
};

function nz(value: number | null | undefined, fallback = 0): number {
  return value ?? fallback;
}

function effRankOf(eff: string | null | undefined): number {
  return eff ? (PSU_EFFICIENCY_RANK[eff] ?? 0) : 0;
}

function isCompactCase(c: PartByCategory<"case">): boolean {
  const mfs = c.specs.mobo_form_factors;
  return Boolean(mfs && !mfs.includes("ATX") && (mfs.includes("mATX") || mfs.includes("Mini-ITX")));
}

function coalesceIds(items: { id: string; qty: number }[]): { id: string; qty: number }[] {
  const byId = new Map<string, number>();
  for (const item of items) {
    byId.set(item.id, (byId.get(item.id) ?? 0) + item.qty);
  }
  return [...byId.entries()].map(([id, qty]) => ({ id, qty }));
}

function getEffectivePrice(part: RecommenderPart, now: Date): number | null {
  let lowest: number | null = null;
  for (const offer of part.offers) {
    if (offer.priceFlag === "suspect") continue;
    if (!isOfferUsableForOptimization(offer, now)) continue;
    if (lowest === null || offer.priceInr < lowest) {
      lowest = offer.priceInr;
    }
  }
  return lowest;
}

function isPrimaryClean(issues: ReturnType<typeof evaluateBuild>["issues"]): boolean {
  for (const issue of issues) {
    if (issue.severity === "error") return false;
    if (issue.ruleClass === "primary" && issue.severity === "unverified") return false;
  }
  return true;
}

function matchesMonitorClass(mon: PartByCategory<"monitor">, cls: MonitorClass): boolean {
  const { resolution, refresh_hz, panel } = mon.specs;
  const hz = nz(refresh_hz);
  if (cls === "gaming_1080p") return resolution === "1080p" && hz >= 144;
  if (cls === "gaming_1440p") return resolution === "1440p" && hz >= 165;
  if (cls === "gaming_4k") return resolution === "4k" && hz >= 60;
  if (cls === "creator") return panel === "ips" && (resolution === "1440p" || resolution === "4k");
  return (
    panel === "ips" && (resolution === "1080p" || resolution === "1440p" || resolution === "4k")
  );
}

function getCpuMetricScore(cpu: PartByCategory<"cpu">, profile: WorkloadProfile): number | null {
  const val = cpu.perf?.indices?.[profile.cpuMetric];
  return typeof val === "number" && val > 0 ? val : null;
}

function getGpuMetricScore(gpu: PartByCategory<"gpu">, profile: WorkloadProfile): number | null {
  const metric = profile.gpuMetric ?? "raster_1080";
  const raw = gpu.perf?.indices?.[metric];
  if (typeof raw !== "number" || raw <= 0) return null;
  if (profile.nvidiaMode === "preferred" && gpu.specs.vendor !== "nvidia") {
    return raw * 0.85;
  }
  return raw;
}

function computeCoreScore(
  cpu: PricedPart<"cpu">,
  gpu: PricedPart<"gpu"> | null,
  profile: WorkloadProfile,
): number {
  const cpuVal = nz(getCpuMetricScore(cpu.part, profile));
  const gpuVal = gpu ? nz(getGpuMetricScore(gpu.part, profile)) : 0;
  const vramVal = gpu ? nz(gpu.part.specs.vram_gb) * 10 : 0;
  const coreCost = cpu.priceInr + (gpu ? gpu.priceInr : 0);
  const effVal =
    profile.weights.efficiency > 0 ? Math.min(200, (10_000 / Math.max(1, coreCost)) * 100) : 0;

  return (
    profile.weights.gpu * gpuVal +
    profile.weights.cpu * cpuVal +
    profile.weights.vram * vramVal +
    profile.weights.efficiency * effVal
  );
}

function computeUpgradeScore(
  resolved: ResolvedBuild,
  profile: WorkloadProfile,
  budgetInr: number,
): number {
  let ramGb = 0;
  let ramSpeed = 0;
  let ramCl = 99;
  for (const m of resolved.memory) {
    ramGb += nz(m.part.specs.modules) * nz(m.part.specs.module_gb) * m.qty;
    ramSpeed = Math.max(ramSpeed, nz(m.part.specs.speed_mt_s));
    ramCl = Math.min(ramCl, nz(m.part.specs.cas_latency, 99));
  }
  const targetRam = getTargetRamGb(profile, budgetInr);
  const cappedRam = Math.min(ramGb, targetRam, profile.maxRamGb);
  const isAm5 = resolved.cpu?.specs.socket === "AM5";
  const ramMetric =
    cappedRam * 2 + (isAm5 && ramSpeed >= 6000 ? 4 : 0) + (isAm5 && ramCl <= 30 ? 2 : 0);

  let storageGb = 0;
  let hasDram = false;
  let totalDrives = 0;
  for (const s of resolved.storage) {
    storageGb += nz(s.part.specs.capacity_gb) * s.qty;
    if (s.part.specs.dram_cache) hasDram = true;
    totalDrives += s.qty;
  }
  const wantsScratch =
    profile.scratchDriveMinBudgetInr !== null && budgetInr >= profile.scratchDriveMinBudgetInr;
  const storageMetric =
    Math.min(storageGb, 4000) / 25 +
    (hasDram ? 6 : 0) +
    (wantsScratch && totalDrives >= 2 ? 40 : 0);

  const effRank = effRankOf(resolved.psu?.specs.efficiency);
  const atx3Bonus =
    resolved.psu?.specs.atx_version === "3.0" || resolved.psu?.specs.atx_version === "3.1" ? 2 : 0;
  const psuMetric = effRank * 2 + atx3Bonus;

  const coolerMetric = resolved.cpu_cooler
    ? 3 + Math.min(nz(resolved.cpu_cooler.specs.rated_tdp_w), 300) / 100
    : 0;
  const caseMetric = Math.min(nz(resolved.case?.specs.included_fans, 2), 4);

  const ramWeight = Math.max(profile.weights.ram, 0.05);
  const storageWeight = Math.max(profile.weights.storage, 0.05);
  return (
    ramWeight * ramMetric +
    storageWeight * storageMetric +
    0.02 * (psuMetric + coolerMetric + caseMetric)
  );
}

function buildCanonicalKey(resolved: ResolvedBuild): string {
  const parts: string[] = [
    resolved.cpu?.id ?? "",
    resolved.cpu_cooler?.id ?? "",
    resolved.motherboard?.id ?? "",
    ...resolved.memory.map((m) => `${m.part.id}x${m.qty}`).sort(),
    ...resolved.storage.map((s) => `${s.part.id}x${s.qty}`).sort(),
    resolved.gpu?.id ?? "",
    resolved.case?.id ?? "",
    resolved.psu?.id ?? "",
    resolved.ups?.id ?? "",
    ...resolved.monitor.map((m) => `${m.part.id}x${m.qty}`).sort(),
  ];
  return parts.join("|");
}

function resolvedToBuildV1(
  resolved: ResolvedBuild,
  profile: WorkloadProfile,
  budgetInr: number,
): BuildV1 {
  return {
    v: 1,
    name: `${profile.label} (${formatINR(budgetInr)})`,
    items: {
      cpu: resolved.cpu?.id,
      cpu_cooler: resolved.cpu_cooler?.id,
      motherboard: resolved.motherboard?.id,
      memory: coalesceIds(resolved.memory.map((m) => ({ id: m.part.id, qty: m.qty }))).map((m) => ({
        id: m.id,
        qty: (m.qty === 2 ? 2 : 1) as 1 | 2,
      })),
      storage: coalesceIds(resolved.storage.map((s) => ({ id: s.part.id, qty: s.qty }))),
      gpu: resolved.gpu?.id,
      case: resolved.case?.id,
      psu: resolved.psu?.id,
      ups: resolved.ups?.id,
      monitor: coalesceIds(resolved.monitor.map((m) => ({ id: m.part.id, qty: m.qty }))),
    },
  };
}

function priceOf(prices: Map<string, number>, id: string): number {
  return nz(prices.get(id));
}

function totalBuildCost(resolved: ResolvedBuild, prices: Map<string, number>): number {
  let sum = 0;
  if (resolved.cpu) sum += priceOf(prices, resolved.cpu.id);
  if (resolved.cpu_cooler) sum += priceOf(prices, resolved.cpu_cooler.id);
  if (resolved.motherboard) sum += priceOf(prices, resolved.motherboard.id);
  if (resolved.gpu) sum += priceOf(prices, resolved.gpu.id);
  if (resolved.case) sum += priceOf(prices, resolved.case.id);
  if (resolved.psu) sum += priceOf(prices, resolved.psu.id);
  if (resolved.ups) sum += priceOf(prices, resolved.ups.id);
  for (const m of resolved.memory) sum += priceOf(prices, m.part.id) * m.qty;
  for (const s of resolved.storage) sum += priceOf(prices, s.part.id) * s.qty;
  for (const mon of resolved.monitor) sum += priceOf(prices, mon.part.id) * mon.qty;
  return sum;
}

interface CatalogBuckets {
  cpus: PricedPart<"cpu">[];
  mobos: PricedPart<"motherboard">[];
  rams: PricedPart<"memory">[];
  storages: PricedPart<"storage">[];
  gpus: PricedPart<"gpu">[];
  cases: PricedPart<"case">[];
  psus: PricedPart<"psu">[];
  coolers: PricedPart<"cpu_cooler">[];
  upsList: PricedPart<"ups">[];
  monitors: PricedPart<"monitor">[];
  priceMap: Map<string, number>;
}

function buildBuckets(snapshot: RecommenderSnapshot, now: Date): CatalogBuckets {
  const buckets: CatalogBuckets = {
    cpus: [],
    mobos: [],
    rams: [],
    storages: [],
    gpus: [],
    cases: [],
    psus: [],
    coolers: [],
    upsList: [],
    monitors: [],
    priceMap: new Map<string, number>(),
  };

  for (const raw of snapshot.parts) {
    const priceInr = getEffectivePrice(raw, now);
    if (priceInr === null) continue;
    buckets.priceMap.set(raw.id, priceInr);

    switch (raw.category) {
      case "cpu":
        buckets.cpus.push({ part: raw, priceInr });
        break;
      case "motherboard":
        buckets.mobos.push({ part: raw, priceInr });
        break;
      case "memory":
        buckets.rams.push({ part: raw, priceInr });
        break;
      case "storage":
        buckets.storages.push({ part: raw, priceInr });
        break;
      case "gpu":
        buckets.gpus.push({ part: raw, priceInr });
        break;
      case "case":
        buckets.cases.push({ part: raw, priceInr });
        break;
      case "psu":
        buckets.psus.push({ part: raw, priceInr });
        break;
      case "cpu_cooler":
        buckets.coolers.push({ part: raw, priceInr });
        break;
      case "ups":
        buckets.upsList.push({ part: raw, priceInr });
        break;
      case "monitor":
        buckets.monitors.push({ part: raw, priceInr });
        break;
    }
  }

  const byPriceThenId = <C extends PartCategory>(a: PricedPart<C>, b: PricedPart<C>): number =>
    a.priceInr !== b.priceInr ? a.priceInr - b.priceInr : a.part.id.localeCompare(b.part.id);

  buckets.cpus.sort(byPriceThenId);
  buckets.mobos.sort(byPriceThenId);
  buckets.rams.sort(byPriceThenId);
  buckets.storages.sort(byPriceThenId);
  buckets.gpus.sort(byPriceThenId);
  buckets.cases.sort(byPriceThenId);
  buckets.psus.sort(byPriceThenId);
  buckets.coolers.sort(byPriceThenId);
  buckets.upsList.sort(byPriceThenId);
  buckets.monitors.sort(byPriceThenId);

  return buckets;
}

function selectCpuPlatformBase(
  cpu: PricedPart<"cpu">,
  monitor: PricedPart<"monitor"> | null,
  profile: WorkloadProfile,
  options: RecommendInput["options"],
  buckets: CatalogBuckets,
): CpuPlatformBase | null {
  const baseDraft: ResolvedBuild = {
    cpu: cpu.part,
    memory: [],
    storage: [],
    monitor: monitor ? [{ part: monitor.part, qty: 1 }] : [],
  };

  let chosenMobo: PricedPart<"motherboard"> | null = null;
  let chosenRam: PricedPart<"memory"> | null = null;
  let bestMoboRamCost = Number.POSITIVE_INFINITY;

  for (const mobo of buckets.mobos) {
    if (mobo.part.specs.socket !== cpu.part.specs.socket) continue;
    if (mobo.priceInr >= bestMoboRamCost) break;
    if (
      options.compact &&
      mobo.part.specs.form_factor !== "mATX" &&
      mobo.part.specs.form_factor !== "Mini-ITX"
    ) {
      continue;
    }
    if (options.wifi && mobo.part.specs.wifi !== true) continue;
    if (!isPrimaryClean(checkCandidate(baseDraft, "motherboard", mobo.part).issues)) continue;

    const draftWithMobo: ResolvedBuild = { ...baseDraft, motherboard: mobo.part };
    let bestDual: PricedPart<"memory"> | null = null;
    let bestAny: PricedPart<"memory"> | null = null;
    for (const ram of buckets.rams) {
      if (ram.part.specs.type !== mobo.part.specs.memory_type) continue;
      const totalGb = nz(ram.part.specs.modules) * nz(ram.part.specs.module_gb);
      if (totalGb < profile.minRamGb || totalGb > profile.maxRamGb) continue;
      if (!isPrimaryClean(checkCandidate(draftWithMobo, "memory", ram.part).issues)) continue;
      if (!bestAny) bestAny = ram;
      if (ram.part.specs.modules === 2) {
        bestDual = ram;
        break;
      }
    }
    const ramPick = bestDual ?? bestAny;
    if (!ramPick) continue;
    const pairCost = mobo.priceInr + ramPick.priceInr;
    if (pairCost < bestMoboRamCost) {
      bestMoboRamCost = pairCost;
      chosenMobo = mobo;
      chosenRam = ramPick;
    }
  }
  if (!chosenMobo || !chosenRam) return null;

  const draft: ResolvedBuild = {
    ...baseDraft,
    motherboard: chosenMobo.part,
    memory: [{ part: chosenRam.part, qty: 1 }],
  };

  let chosenStorage: PricedPart<"storage"> | null = null;
  for (const st of buckets.storages) {
    if (st.part.specs.interface !== "nvme") continue;
    if (nz(st.part.specs.capacity_gb) < profile.minStorageGb) continue;
    if (!isPrimaryClean(checkCandidate(draft, "storage", st.part).issues)) continue;
    chosenStorage = st;
    break;
  }
  if (!chosenStorage) return null;
  draft.storage = [{ part: chosenStorage.part, qty: 1 }];

  let chosenCooler: PricedPart<"cpu_cooler"> | undefined;
  const peakW = nz(cpu.part.specs.peak_w, 120);
  if (!(cpu.part.specs.bundled_cooler === true && peakW <= 90)) {
    for (const clr of buckets.coolers) {
      if (nz(clr.part.specs.rated_tdp_w) < peakW) continue;
      if (!isPrimaryClean(checkCandidate(draft, "cpu_cooler", clr.part).issues)) continue;
      chosenCooler = clr;
      break;
    }
    if (!chosenCooler) return null;
  }

  return {
    motherboard: chosenMobo.part,
    memory: chosenRam.part,
    storage: chosenStorage.part,
    cooler: chosenCooler?.part,
    baseCost:
      cpu.priceInr +
      chosenMobo.priceInr +
      chosenRam.priceInr +
      chosenStorage.priceInr +
      (chosenCooler ? chosenCooler.priceInr : 0) +
      (monitor ? monitor.priceInr : 0),
  };
}

function selectPairPlatform(
  cpu: PricedPart<"cpu">,
  cpuBase: CpuPlatformBase,
  gpu: PricedPart<"gpu"> | null,
  monitor: PricedPart<"monitor"> | null,
  options: RecommendInput["options"],
  buckets: CatalogBuckets,
  eligibleCasesForCpu: PricedPart<"case">[],
): ResolvedBuild | null {
  const draft: ResolvedBuild = {
    cpu: cpu.part,
    cpu_cooler: cpuBase.cooler,
    motherboard: cpuBase.motherboard,
    memory: [{ part: cpuBase.memory, qty: 1 }],
    storage: [{ part: cpuBase.storage, qty: 1 }],
    gpu: gpu?.part,
    monitor: monitor ? [{ part: monitor.part, qty: 1 }] : [],
  };

  const basePower = computePowerSummary(draft);
  const requireAtx3 = gpu !== null && nz(gpu.part.specs.tbp_w) >= 300;
  const candidatePsus = buckets.psus.filter((p) => {
    if (nz(p.part.specs.wattage_w) < basePower.recommendedPsuW) return false;
    if (effRankOf(p.part.specs.efficiency) < 2) return false;
    if (requireAtx3 && p.part.specs.atx_version !== "3.0" && p.part.specs.atx_version !== "3.1") {
      return false;
    }
    return isPrimaryClean(checkCandidate(draft, "psu", p.part).issues);
  });
  if (candidatePsus.length === 0) return null;

  const gpuLen = gpu ? nz(gpu.part.specs.length_mm) : 0;
  const gpuSlots = gpu ? nz(gpu.part.specs.slots) : 0;
  const cheapestPsuPrice = nz(candidatePsus[0]?.priceInr);
  let bestCasePsu: { c: PricedPart<"case">; p: PricedPart<"psu">; cost: number } | null = null;
  for (const c of eligibleCasesForCpu) {
    if (bestCasePsu && c.priceInr + cheapestPsuPrice >= bestCasePsu.cost) break;
    if (gpu && nz(c.part.specs.max_gpu_length_mm) < gpuLen) continue;
    if (gpu && c.part.specs.max_gpu_slots !== null && c.part.specs.max_gpu_slots < gpuSlots) {
      continue;
    }
    const withCase: ResolvedBuild = { ...draft, case: c.part };
    const casePower = computePowerSummary(withCase);
    for (const p of candidatePsus) {
      const combinedCost = c.priceInr + p.priceInr;
      if (bestCasePsu && combinedCost >= bestCasePsu.cost) break;
      if (nz(p.part.specs.wattage_w) < casePower.recommendedPsuW) continue;
      if (nz(c.part.specs.max_psu_length_mm) < nz(p.part.specs.length_mm)) continue;
      const withBoth: ResolvedBuild = { ...withCase, psu: p.part };
      if (!isPrimaryClean(evaluateBuild(withBoth).issues)) continue;
      bestCasePsu = { c, p, cost: combinedCost };
      break;
    }
  }
  if (!bestCasePsu) return null;
  draft.case = bestCasePsu.c.part;
  draft.psu = bestCasePsu.p.part;

  if (options.ups) {
    const power = computePowerSummary(draft);
    const upsSummary = computeUpsSummary(draft, power);
    const requiredWatts = nz(upsSummary?.acPeakW) * 1.25;
    const preferPureSine = nz(draft.psu.specs.wattage_w) >= 750;
    const validUps = buckets.upsList.filter((u) => {
      if (nz(u.part.specs.watts) < requiredWatts) return false;
      return isPrimaryClean(checkCandidate(draft, "ups", u.part).issues);
    });
    const pureSinePick = preferPureSine
      ? validUps.find((u) => u.part.specs.waveform === "pure_sine")
      : undefined;
    const chosenUps = pureSinePick ?? validUps[0];
    if (!chosenUps) return null;
    draft.ups = chosenUps.part;
  }

  return isPrimaryClean(evaluateBuild(draft).issues) ? draft : null;
}

function runUpgradePass(
  baseResolved: ResolvedBuild,
  profile: WorkloadProfile,
  budgetInr: number,
  options: RecommendInput["options"],
  buckets: CatalogBuckets,
): ResolvedBuild {
  let current: ResolvedBuild = {
    ...baseResolved,
    memory: [...baseResolved.memory],
    storage: [...baseResolved.storage],
    monitor: [...baseResolved.monitor],
  };

  for (let step = 0; step < 8; step++) {
    const currentCost = totalBuildCost(current, buckets.priceMap);
    const remaining = budgetInr - currentCost;
    if (remaining <= 0) break;

    const currentUpgradeScore = computeUpgradeScore(current, profile, budgetInr);
    let bestMove: {
      next: ResolvedBuild;
      efficiency: number;
      deltaCost: number;
      key: string;
    } | null = null;
    const setBestMove = (candidate: {
      next: ResolvedBuild;
      efficiency: number;
      deltaCost: number;
      key: string;
    }) => {
      bestMove = candidate;
    };

    const consider = (next: ResolvedBuild, key: string) => {
      const nextCost = totalBuildCost(next, buckets.priceMap);
      const deltaCost = nextCost - currentCost;
      if (deltaCost <= 0 || deltaCost > remaining) return;
      const nextScore = computeUpgradeScore(next, profile, budgetInr);
      const deltaScore = nextScore - currentUpgradeScore;
      if (deltaScore <= 1e-6) return;
      const evalRes = evaluateBuild(next);
      if (!isPrimaryClean(evalRes.issues)) return;

      if (options.ups && next.ups) {
        const upsSum = computeUpsSummary(next, evalRes.power);
        if (nz(next.ups.specs.watts) < nz(upsSum?.acPeakW) * 1.25) return;
      }

      const efficiency = deltaScore / deltaCost;
      if (
        !bestMove ||
        efficiency > bestMove.efficiency + 1e-12 ||
        (Math.abs(efficiency - bestMove.efficiency) <= 1e-12 &&
          (deltaCost < bestMove.deltaCost ||
            (deltaCost === bestMove.deltaCost && key.localeCompare(bestMove.key) < 0)))
      ) {
        setBestMove({ next, efficiency, deltaCost, key });
      }
    };

    const targetRam = getTargetRamGb(profile, budgetInr);
    for (const ram of buckets.rams) {
      if (ram.part.specs.type !== current.motherboard?.specs.memory_type) continue;
      const totalGb = nz(ram.part.specs.modules) * nz(ram.part.specs.module_gb);
      if (totalGb < profile.minRamGb || totalGb > Math.min(targetRam, profile.maxRamGb)) continue;
      if (ram.part.id === current.memory[0]?.part.id) continue;
      consider({ ...current, memory: [{ part: ram.part, qty: 1 }] }, `1-ram-${ram.part.id}`);
    }

    const totalStorageCount = current.storage.reduce((sum, e) => sum + e.qty, 0);
    const wantsScratch =
      profile.scratchDriveMinBudgetInr !== null &&
      budgetInr >= profile.scratchDriveMinBudgetInr &&
      totalStorageCount === 1;
    if (wantsScratch) {
      const scratchPick = buckets.storages.find(
        (s) => s.part.specs.interface === "nvme" && nz(s.part.specs.capacity_gb) >= 1000,
      );
      if (scratchPick) {
        const first = current.storage[0];
        const nextStorage =
          first && first.part.id === scratchPick.part.id
            ? [{ part: first.part, qty: first.qty + 1 }]
            : [...current.storage, { part: scratchPick.part, qty: 1 }];
        consider({ ...current, storage: nextStorage }, `2-scratch-${scratchPick.part.id}`);
      }
    }
    const primaryStorage = current.storage[0];
    if (primaryStorage) {
      const restStorage = current.storage.slice(1);
      for (const st of buckets.storages) {
        if (st.part.specs.interface !== "nvme") continue;
        if (st.part.id === primaryStorage.part.id) continue;
        if (restStorage.some((r) => r.part.id === st.part.id)) continue;
        if (nz(st.part.specs.capacity_gb) < nz(primaryStorage.part.specs.capacity_gb)) continue;
        const nextStorage =
          primaryStorage.qty > 1
            ? [
                { part: st.part, qty: 1 },
                { part: primaryStorage.part, qty: primaryStorage.qty - 1 },
                ...restStorage,
              ]
            : [{ part: st.part, qty: 1 }, ...restStorage];
        consider({ ...current, storage: nextStorage }, `2-storage-${st.part.id}`);
      }
    }

    const curEff = effRankOf(current.psu?.specs.efficiency);
    const curPsuW = nz(current.psu?.specs.wattage_w);
    for (const psu of buckets.psus) {
      const eff = effRankOf(psu.part.specs.efficiency);
      if (eff <= curEff && psu.part.specs.atx_version === current.psu?.specs.atx_version) continue;
      if (nz(psu.part.specs.wattage_w) < curPsuW) continue;
      consider({ ...current, psu: psu.part }, `3-psu-${psu.part.id}`);
    }

    const curTdp = nz(current.cpu_cooler?.specs.rated_tdp_w);
    for (const clr of buckets.coolers) {
      if (nz(clr.part.specs.rated_tdp_w) <= curTdp) continue;
      consider({ ...current, cpu_cooler: clr.part }, `4-cooler-${clr.part.id}`);
    }

    const curFans = nz(current.case?.specs.included_fans);
    for (const c of buckets.cases) {
      if (nz(c.part.specs.included_fans) <= curFans) continue;
      if (options.compact && !isCompactCase(c.part)) continue;
      consider({ ...current, case: c.part }, `5-case-${c.part.id}`);
    }

    const chosenMove = bestMove as { next: ResolvedBuild } | null;
    if (!chosenMove) break;
    current = chosenMove.next;
  }

  return current;
}

function buildExplanations(
  resolved: ResolvedBuild,
  totalInr: number,
  profile: WorkloadProfile,
  prices: Map<string, number>,
): Explanation[] {
  const explanations: Explanation[] = [];
  const cpu = resolved.cpu;
  const psu = resolved.psu;

  if (resolved.gpu) {
    const gpuPrice = priceOf(prices, resolved.gpu.id);
    const pct = Math.round((gpuPrice / Math.max(1, totalInr)) * 100);
    const vram = nz(resolved.gpu.specs.vram_gb);
    explanations.push({
      slot: "gpu",
      headline: `GPU takes ${pct}% (${formatINR(gpuPrice)})`,
      detail: `${resolved.gpu.name} (${vram} GB VRAM) maximizes ${profile.label} performance per ₹ among in-stock GPUs.`,
    });
  } else if (cpu) {
    explanations.push({
      slot: "gpu",
      headline: "Integrated graphics selected",
      detail: `Uses ${cpu.name} integrated graphics to keep power draw and cost low for ${profile.label}.`,
    });
  }

  if (cpu) {
    const cpuPrice = priceOf(prices, cpu.id);
    const cpuPct = Math.round((cpuPrice / Math.max(1, totalInr)) * 100);
    explanations.push({
      slot: "cpu",
      headline: `CPU takes ${cpuPct}% (${formatINR(cpuPrice)})`,
      detail: `${cpu.name} on ${cpu.specs.socket} balances ${profile.cpuMetric.toUpperCase()} index against platform cost.`,
    });
  }

  let ramGb = 0;
  for (const m of resolved.memory) {
    ramGb += nz(m.part.specs.modules) * nz(m.part.specs.module_gb) * m.qty;
  }
  const ramReason =
    profile.id.startsWith("gaming_") && ramGb >= 32
      ? "RAM capped at 32 GB: gaming sees no benefit beyond."
      : `Meets ${profile.label} memory target (${ramGb} GB ${resolved.memory[0]?.part.specs.type}).`;
  explanations.push({
    slot: "memory",
    headline: `${ramGb} GB dual-channel memory`,
    detail: ramReason,
  });

  if (psu) {
    const power = computePowerSummary(resolved);
    const psuW = nz(psu.specs.wattage_w);
    const headroom = nz(power.headroomPct);
    explanations.push({
      slot: "psu",
      headline: `${psuW} W ${psu.specs.efficiency} PSU (${headroom}% headroom)`,
      detail: `Covers ${power.dcPeakW} W peak DC load (recommended ${power.recommendedPsuW} W) with verified connector clearance.`,
    });
  }

  if (resolved.ups) {
    const upsPrice = priceOf(prices, resolved.ups.id);
    explanations.push({
      slot: "ups",
      headline: `${resolved.ups.specs.va} VA / ${resolved.ups.specs.watts} W UPS (${formatINR(upsPrice)})`,
      detail: `${resolved.ups.specs.waveform === "pure_sine" ? "Pure sine wave" : "Stepped sine"} backup sized for ≥ 25% AC peak headroom.`,
    });
  }

  const firstMon = resolved.monitor[0];
  if (firstMon) {
    const mon = firstMon.part;
    const monPrice = priceOf(prices, mon.id);
    explanations.push({
      slot: "monitor",
      headline: `${mon.specs.resolution?.toUpperCase()} ${mon.specs.refresh_hz} Hz display (${formatINR(monPrice)})`,
      detail: `Reserved ${mon.name} matching ${profile.label} resolution and panel targets.`,
    });
  }

  return explanations;
}

function selectTopCandidates<C extends PartCategory>(
  items: PricedPart<C>[],
  scoreFn: (part: PartByCategory<C>) => number,
  topByValue: number,
  topByRaw: number,
): PricedPart<C>[] {
  const byValue = [...items]
    .sort((a, b) => {
      const va = scoreFn(a.part) / a.priceInr;
      const vb = scoreFn(b.part) / b.priceInr;
      return va !== vb ? vb - va : a.part.id.localeCompare(b.part.id);
    })
    .slice(0, topByValue);
  const byRaw = [...items]
    .sort((a, b) => {
      const sa = scoreFn(a.part);
      const sb = scoreFn(b.part);
      return sa !== sb ? sb - sa : a.part.id.localeCompare(b.part.id);
    })
    .slice(0, topByRaw);
  const map = new Map<string, PricedPart<C>>();
  for (const item of [...byValue, ...byRaw]) map.set(item.part.id, item);
  return [...map.values()];
}

export function solve(input: RecommendInput, snapshot: RecommenderSnapshot): SolveResult {
  const profile = WORKLOAD_PROFILES[input.workload];
  const now = new Date(snapshot.generatedAt);
  const buckets = buildBuckets(snapshot, now);

  let reservedMonitor: PricedPart<"monitor"> | null = null;
  if (input.options.monitor) {
    reservedMonitor =
      buckets.monitors.find((m) => matchesMonitorClass(m.part, profile.monitorClass)) ?? null;
    if (!reservedMonitor) {
      return {
        status: "infeasible",
        minimumBudgetInr: 0,
        reason: `No in-stock monitor matches the ${profile.label} display requirements.`,
        snapshotAt: snapshot.generatedAt,
      };
    }
  }

  const eligibleCpus = buckets.cpus.filter((c) => {
    if (c.part.specs.socket === null) return false;
    if (input.options.cpuVendor === "amd" && c.part.brandId !== "amd") return false;
    if (input.options.cpuVendor === "intel" && c.part.brandId !== "intel") return false;
    return getCpuMetricScore(c.part, profile) !== null;
  });

  const candidateCpus = selectTopCandidates(
    eligibleCpus,
    (p) => nz(getCpuMetricScore(p, profile)),
    12,
    4,
  );

  const dgpuAllowed =
    profile.noGpuOnlyBelowInr === null || input.budgetInr >= profile.noGpuOnlyBelowInr;
  const eligibleGpus = dgpuAllowed
    ? buckets.gpus.filter((g) => {
        if (nz(g.part.specs.vram_gb) < profile.minVramGb) return false;
        if (profile.nvidiaMode === "required" && g.part.specs.vendor !== "nvidia") return false;
        return getGpuMetricScore(g.part, profile) !== null;
      })
    : [];

  const gpuSlots: (PricedPart<"gpu"> | null)[] = selectTopCandidates(
    eligibleGpus,
    (p) => nz(getGpuMetricScore(p, profile)),
    15,
    4,
  );
  if (profile.allowNoGpu) {
    gpuSlots.push(null);
  }

  const feasible: BuiltCandidate[] = [];
  let cheapestAny: { resolved: ResolvedBuild; totalInr: number; key: string } | null = null;
  const minCasePrice = nz(buckets.cases[0]?.priceInr);
  const minPsuPrice = nz(buckets.psus[0]?.priceInr);
  const minUpsPrice = input.options.ups ? nz(buckets.upsList[0]?.priceInr) : 0;

  for (const cpu of candidateCpus) {
    const cpuBase = selectCpuPlatformBase(cpu, reservedMonitor, profile, input.options, buckets);
    if (!cpuBase) continue;

    const cpuDraftForCase: ResolvedBuild = {
      cpu: cpu.part,
      cpu_cooler: cpuBase.cooler,
      motherboard: cpuBase.motherboard,
      memory: [{ part: cpuBase.memory, qty: 1 }],
      storage: [{ part: cpuBase.storage, qty: 1 }],
      monitor: reservedMonitor ? [{ part: reservedMonitor.part, qty: 1 }] : [],
    };
    const eligibleCasesForCpu = buckets.cases.filter((c) => {
      if (input.options.compact && !isCompactCase(c.part)) return false;
      return isPrimaryClean(checkCandidate(cpuDraftForCase, "case", c.part).issues);
    });
    if (eligibleCasesForCpu.length === 0) continue;

    for (const gpu of gpuSlots) {
      if (gpu === null && cpu.part.specs.igpu !== true) continue;

      const lowerBound =
        cpuBase.baseCost + (gpu ? gpu.priceInr : 0) + minCasePrice + minPsuPrice + minUpsPrice;
      if (cheapestAny && lowerBound > input.budgetInr && lowerBound >= cheapestAny.totalInr) {
        continue;
      }

      const base = selectPairPlatform(
        cpu,
        cpuBase,
        gpu,
        reservedMonitor,
        input.options,
        buckets,
        eligibleCasesForCpu,
      );
      if (!base) continue;

      const totalInr = totalBuildCost(base, buckets.priceMap);
      const key = buildCanonicalKey(base);
      if (
        !cheapestAny ||
        totalInr < cheapestAny.totalInr ||
        (totalInr === cheapestAny.totalInr && key.localeCompare(cheapestAny.key) < 0)
      ) {
        cheapestAny = { resolved: base, totalInr, key };
      }

      if (totalInr <= input.budgetInr) {
        const coreScore = computeCoreScore(cpu, gpu, profile);
        const upgradeScore = computeUpgradeScore(base, profile, input.budgetInr);
        feasible.push({
          resolved: base,
          prices: buckets.priceMap,
          totalInr,
          coreScore,
          upgradeScore,
          score: coreScore + upgradeScore,
        });
      }
    }
  }

  if (feasible.length === 0) {
    if (!cheapestAny) {
      return {
        status: "infeasible",
        minimumBudgetInr: 0,
        reason: `No compatible in-stock configuration satisfies ${profile.label} with the selected options.`,
        snapshotAt: snapshot.generatedAt,
      };
    }
    return {
      status: "infeasible",
      minimumBudgetInr: cheapestAny.totalInr,
      closestBuild: resolvedToBuildV1(cheapestAny.resolved, profile, cheapestAny.totalInr),
      reason: `${profile.label} requires at least ${formatINR(cheapestAny.totalInr)} with current in-stock Indian pricing (your budget is ${formatINR(input.budgetInr)}).`,
      snapshotAt: snapshot.generatedAt,
    };
  }

  feasible.sort((a, b) => {
    if (Math.abs(b.coreScore - a.coreScore) > 1e-9) return b.coreScore - a.coreScore;
    if (a.totalInr !== b.totalInr) return a.totalInr - b.totalInr;
    return buildCanonicalKey(a.resolved).localeCompare(buildCanonicalKey(b.resolved));
  });

  const top10 = feasible.slice(0, 10);
  const upgraded = top10.map((cand) => {
    const nextResolved = runUpgradePass(
      cand.resolved,
      profile,
      input.budgetInr,
      input.options,
      buckets,
    );
    const nextTotal = totalBuildCost(nextResolved, buckets.priceMap);
    const nextUpgrade = computeUpgradeScore(nextResolved, profile, input.budgetInr);
    return {
      resolved: nextResolved,
      prices: cand.prices,
      totalInr: nextTotal,
      coreScore: cand.coreScore,
      upgradeScore: nextUpgrade,
      score: cand.coreScore + nextUpgrade,
    };
  });

  upgraded.sort((a, b) => {
    const coreDiff = b.coreScore - a.coreScore;
    if (Math.abs(coreDiff) > 1e-9) return coreDiff;
    const scoreDiff = b.score - a.score;
    if (Math.abs(scoreDiff) > 1e-9) return scoreDiff;
    if (a.totalInr !== b.totalInr) return a.totalInr - b.totalInr;
    return buildCanonicalKey(a.resolved).localeCompare(buildCanonicalKey(b.resolved));
  });

  const winner = upgraded[0] as BuiltCandidate;
  return {
    status: "ok",
    build: resolvedToBuildV1(winner.resolved, profile, input.budgetInr),
    totalInr: winner.totalInr,
    coreScore: Math.round(winner.coreScore * 100) / 100,
    score: Math.round(winner.score * 100) / 100,
    explanations: buildExplanations(winner.resolved, winner.totalInr, profile, buckets.priceMap),
    snapshotAt: snapshot.generatedAt,
  };
}
