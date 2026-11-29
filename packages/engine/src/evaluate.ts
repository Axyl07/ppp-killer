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

function setSlotOnScratch(
  scratch: ResolvedBuild,
  base: ResolvedBuild,
  slot: PartCategory,
  candidate: CatalogPart,
): void {
  switch (slot) {
    case "cpu":
      scratch.cpu = candidate as PartByCategory<"cpu">;
      return;
    case "cpu_cooler":
      scratch.cpu_cooler = candidate as PartByCategory<"cpu_cooler">;
      return;
    case "motherboard":
      scratch.motherboard = candidate as PartByCategory<"motherboard">;
      return;
    case "gpu":
      scratch.gpu = candidate as PartByCategory<"gpu">;
      return;
    case "case":
      scratch.case = candidate as PartByCategory<"case">;
      return;
    case "psu":
      scratch.psu = candidate as PartByCategory<"psu">;
      return;
    case "ups":
      scratch.ups = candidate as PartByCategory<"ups">;
      return;
    case "memory":
      scratch.memory = [...base.memory, { part: candidate as PartByCategory<"memory">, qty: 1 }];
      return;
    case "storage":
      scratch.storage = [...base.storage, { part: candidate as PartByCategory<"storage">, qty: 1 }];
      return;
    case "monitor":
      scratch.monitor = [...base.monitor, { part: candidate as PartByCategory<"monitor">, qty: 1 }];
      return;
  }
}

function appendAll(target: Issue[], src: Issue[]): void {
  for (let i = 0; i < src.length; i += 1) {
    const item = src[i];
    if (item) target.push(item);
  }
}

/**
 * Runs only rule groups that can be affected by changing `slot` — identical semantics
 * to full evaluation for `slot`-relevant issues, with minimal allocations for 500-part pickers.
 */
function evaluateSlotIssues(build: ResolvedBuild, slot: PartCategory): Issue[] {
  const issues: Issue[] = [];

  if (slot === "cpu" || slot === "motherboard") {
    appendAll(issues, checkCpuMoboRules(build));
  }
  if (slot === "cpu" || slot === "motherboard" || slot === "memory") {
    appendAll(issues, checkMemoryRules(build));
  }
  if (slot === "motherboard" || slot === "case" || slot === "psu" || slot === "storage") {
    appendAll(issues, checkFormFactorRules(build));
  }
  if (
    slot === "cpu" ||
    slot === "cpu_cooler" ||
    slot === "case" ||
    slot === "gpu" ||
    slot === "memory"
  ) {
    appendAll(issues, checkCoolerGpuRules(build).issues);
  }
  if (slot === "motherboard" || slot === "case" || slot === "storage") {
    appendAll(issues, checkStorageRules(build));
  }
  if (build.psu || build.ups) {
    const power = computePowerSummary(build);
    const ups = build.ups ? computeUpsSummary(build, power) : undefined;
    appendAll(issues, checkPowerUpsRules(build, power, ups));
  }

  return issues;
}

function issueSignature(i: Issue): string {
  return `${i.ruleId}:${i.severity}:${i.slots.join(",")}:${i.title}`;
}

function evaluateScratchAgainstBaseline(
  nextBuild: ResolvedBuild,
  slot: PartCategory,
  baselineSignatures: ReadonlySet<string>,
): CandidateCheckResult {
  const slotIssues = evaluateSlotIssues(nextBuild, slot);

  const relevantIssues: Issue[] = [];
  let hasError = false;
  let hasPrimaryUnverified = false;

  for (let i = 0; i < slotIssues.length; i += 1) {
    const issue = slotIssues[i];
    if (!issue) continue;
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
  const scratch: ResolvedBuild = { ...build };
  setSlotOnScratch(scratch, build, slot, candidate);
  return evaluateScratchAgainstBaseline(scratch, slot, baselineSigs);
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
  const scratch: ResolvedBuild = { ...build };
  const results = new Array<CandidateVerdict<P>>(candidates.length);

  for (let i = 0; i < candidates.length; i += 1) {
    const part = candidates[i] as P;
    setSlotOnScratch(scratch, build, category, part);
    const res = evaluateScratchAgainstBaseline(scratch, category, baselineSigs);
    results[i] = {
      part,
      verdict: res.verdict,
      issues: res.issues,
    };
  }

  return results;
}
