import type { CatalogPart, PartByCategory, PartCategory } from "@rig/schema";
import { computePowerSummary, computeUpsSummary } from "./power.ts";
import { isBuildEmpty } from "./resolver.ts";
import { checkCoolerGpuRules } from "./rules/cooler-gpu.ts";
import { checkCpuMoboRules } from "./rules/cpu-mobo.ts";
import { checkFormFactorRules } from "./rules/form-factor.ts";
import { checkMemoryRules } from "./rules/memory.ts";
import { checkPowerUpsRules } from "./rules/power-ups.ts";
import { checkStorageRules } from "./rules/storage.ts";
import type {
  BuildStatus,
  CandidateCheckResult,
  CandidateVerdict,
  Evaluation,
  Issue,
  ResolvedBuild,
} from "./types.ts";

export interface EvaluateOptions {
  now?: Date;
  upsCatalog?: readonly PartByCategory<"ups">[];
}

export function evaluateBuild(build: ResolvedBuild, opts?: EvaluateOptions): Evaluation {
  const power = computePowerSummary(build);
  const ups = computeUpsSummary(build, power, opts?.upsCatalog);

  if (isBuildEmpty(build)) {
    return {
      status: "empty",
      issues: [],
      power,
      unverifiedCount: 0,
    };
  }

  const coolerGpu = checkCoolerGpuRules(build);
  const issues: Issue[] = [
    ...checkCpuMoboRules(build),
    ...checkMemoryRules(build),
    ...checkFormFactorRules(build),
    ...coolerGpu.issues,
    ...checkPowerUpsRules(build, power, ups),
    ...checkStorageRules(build),
  ];

  const hasError = issues.some((i) => i.severity === "error");
  const hasWarning = issues.some((i) => i.severity === "warning");
  const unverifiedCount = issues.filter((i) => i.severity === "unverified").length;

  let status: BuildStatus = "ok";
  if (hasError) status = "errors";
  else if (hasWarning || unverifiedCount > 0) status = "warnings";

  return {
    status,
    issues,
    power,
    ...(ups ? { ups } : {}),
    ...(coolerGpu.radiatorPlacement ? { radiatorPlacement: coolerGpu.radiatorPlacement } : {}),
    unverifiedCount,
  };
}

function withCandidate(
  build: ResolvedBuild,
  slot: PartCategory,
  candidate: CatalogPart,
): ResolvedBuild {
  switch (slot) {
    case "cpu":
      return { ...build, cpu: candidate as PartByCategory<"cpu"> };
    case "cpu_cooler":
      return { ...build, cpu_cooler: candidate as PartByCategory<"cpu_cooler"> };
    case "motherboard":
      return { ...build, motherboard: candidate as PartByCategory<"motherboard"> };
    case "gpu":
      return { ...build, gpu: candidate as PartByCategory<"gpu"> };
    case "case":
      return { ...build, case: candidate as PartByCategory<"case"> };
    case "psu":
      return { ...build, psu: candidate as PartByCategory<"psu"> };
    case "ups":
      return { ...build, ups: candidate as PartByCategory<"ups"> };
    case "memory":
      return {
        ...build,
        memory: [...build.memory, { part: candidate as PartByCategory<"memory">, qty: 1 }],
      };
    case "storage":
      return {
        ...build,
        storage: [...build.storage, { part: candidate as PartByCategory<"storage">, qty: 1 }],
      };
    case "monitor":
      return {
        ...build,
        monitor: [...build.monitor, { part: candidate as PartByCategory<"monitor">, qty: 1 }],
      };
  }
}

/**
 * Runs only rule groups that can be affected by changing `slot` — identical semantics
 * to full evaluation for `slot`-relevant issues, with ~5x lower latency for 500-part pickers.
 */
function evaluateSlotIssues(build: ResolvedBuild, slot: PartCategory): Issue[] {
  const issues: Issue[] = [];

  const needsPower =
    slot === "cpu" ||
    slot === "cpu_cooler" ||
    slot === "motherboard" ||
    slot === "memory" ||
    slot === "storage" ||
    slot === "gpu" ||
    slot === "case" ||
    slot === "psu" ||
    slot === "ups" ||
    slot === "monitor";

  if (slot === "cpu" || slot === "motherboard" || slot === "gpu") {
    issues.push(...checkCpuMoboRules(build));
  }
  if (slot === "cpu" || slot === "motherboard" || slot === "memory") {
    issues.push(...checkMemoryRules(build));
  }
  if (slot === "motherboard" || slot === "case" || slot === "psu" || slot === "storage") {
    issues.push(...checkFormFactorRules(build));
  }
  if (
    slot === "cpu" ||
    slot === "cpu_cooler" ||
    slot === "case" ||
    slot === "gpu" ||
    slot === "memory"
  ) {
    issues.push(...checkCoolerGpuRules(build).issues);
  }
  if (slot === "motherboard" || slot === "case" || slot === "storage") {
    issues.push(...checkStorageRules(build));
  }
  if (needsPower && (build.psu || build.ups)) {
    const power = computePowerSummary(build);
    const ups = build.ups ? computeUpsSummary(build, power) : undefined;
    issues.push(...checkPowerUpsRules(build, power, ups));
  }

  return issues;
}

function issueSignature(i: Issue): string {
  return `${i.ruleId}:${i.severity}:${i.slots.join(",")}:${i.title}`;
}

function evaluateCandidateAgainstBaseline(
  build: ResolvedBuild,
  slot: PartCategory,
  candidate: CatalogPart,
  baselineSignatures: ReadonlySet<string>,
): CandidateCheckResult {
  const nextBuild = withCandidate(build, slot, candidate);
  const slotIssues = evaluateSlotIssues(nextBuild, slot);

  const relevantIssues: Issue[] = [];
  let hasError = false;
  let hasPrimaryUnverified = false;

  for (const issue of slotIssues) {
    if (issue.slots.includes(slot) || !baselineSignatures.has(issueSignature(issue))) {
      relevantIssues.push(issue);
      if (issue.severity === "error") hasError = true;
      else if (issue.severity === "unverified" && issue.ruleClass === "primary") {
        hasPrimaryUnverified = true;
      }
    }
  }

  if (hasError) return { verdict: "incompatible", issues: relevantIssues };
  if (hasPrimaryUnverified) return { verdict: "unverified", issues: relevantIssues };
  return { verdict: "compatible", issues: relevantIssues };
}

export function checkCandidate(
  build: ResolvedBuild,
  slot: PartCategory,
  candidate: CatalogPart,
): CandidateCheckResult {
  const baselineSigs = new Set(evaluateSlotIssues(build, slot).map(issueSignature));
  return evaluateCandidateAgainstBaseline(build, slot, candidate, baselineSigs);
}

/**
 * Evaluates a list of candidates against the current build, preserving exact input order.
 */
export function filterCompatibleParts<P extends CatalogPart>(
  build: ResolvedBuild,
  category: PartCategory,
  candidates: readonly P[],
): CandidateVerdict<P>[] {
  const baselineSigs = new Set(evaluateSlotIssues(build, category).map(issueSignature));

  return candidates.map((part) => {
    const res = evaluateCandidateAgainstBaseline(build, category, part, baselineSigs);
    return {
      part,
      verdict: res.verdict,
      issues: res.issues,
    };
  });
}
