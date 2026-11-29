import type { PartByCategory, PartCategory } from "@rig/schema";

export type IssueSeverity = "error" | "warning" | "info" | "unverified";
export type RuleClass = "primary" | "secondary";
export type RadiatorPosition = "top" | "front" | "side" | "rear";
export type BuildStatus = "empty" | "ok" | "warnings" | "errors";
export type CandidateVerdictKind = "compatible" | "incompatible" | "unverified";

export interface Constraint {
  field: string;
  op: "eq" | "lte" | "gte" | "in" | "includes";
  value: unknown;
}

export type Fix =
  | { kind: "filter"; category: PartCategory; label: string; constraint: Constraint }
  | { kind: "swap"; slot: PartCategory; partIds: string[]; label: string }
  | { kind: "remove"; slot: PartCategory; label: string };

export interface IssueValues {
  required: number;
  available: number;
  unit: "mm" | "W" | "slots" | "GB" | "count";
}

export interface Issue {
  ruleId: string;
  ruleClass: RuleClass;
  severity: IssueSeverity;
  slots: PartCategory[];
  title: string;
  detail: string;
  values?: IssueValues;
  fixes: Fix[];
}

export interface QuantifiedPart<C extends PartCategory> {
  part: PartByCategory<C>;
  qty: number;
}

export interface ResolvedBuild {
  cpu?: PartByCategory<"cpu">;
  cpu_cooler?: PartByCategory<"cpu_cooler">;
  motherboard?: PartByCategory<"motherboard">;
  gpu?: PartByCategory<"gpu">;
  case?: PartByCategory<"case">;
  psu?: PartByCategory<"psu">;
  ups?: PartByCategory<"ups">;
  memory: QuantifiedPart<"memory">[];
  storage: QuantifiedPart<"storage">[];
  monitor: QuantifiedPart<"monitor">[];
}

export interface PowerBreakdown {
  cpuW: number;
  gpuW: number;
  motherboardW: number;
  memoryW: number;
  storageW: number;
  coolingAndFansW: number;
}

export interface PowerSummary {
  dcPeakW: number;
  recommendedPsuW: number;
  psuWattageW: number | null;
  headroomPct: number | null;
  breakdown: PowerBreakdown;
  unverifiedPower: boolean;
}

export interface UpsSummary {
  acPeakW: number;
  acTypicalW: number;
  psuEfficiency: number;
  monitorW: number;
  fallbackVA: number;
  selectedUpsWatts: number | null;
  recommendedUpsIds: string[];
  runtimeRangeMin: [number, number] | null;
  runtimeLabel: string | null;
}

export interface Evaluation {
  status: BuildStatus;
  issues: Issue[];
  power: PowerSummary;
  ups?: UpsSummary;
  radiatorPlacement?: RadiatorPosition;
  unverifiedCount: number;
}

export interface CandidateCheckResult {
  verdict: CandidateVerdictKind;
  issues: Issue[];
}

export interface CandidateVerdict<P = unknown> {
  part: P;
  verdict: CandidateVerdictKind;
  issues: Issue[];
}

export function serializeConstraint(c: Constraint): string {
  return `${c.field}:${c.op}:${JSON.stringify(c.value)}`;
}

export function deserializeConstraint(raw: string): Constraint | null {
  const firstColon = raw.indexOf(":");
  if (firstColon <= 0) return null;
  const secondColon = raw.indexOf(":", firstColon + 1);
  if (secondColon <= firstColon + 1) return null;

  const field = raw.slice(0, firstColon);
  const op = raw.slice(firstColon + 1, secondColon);
  if (op !== "eq" && op !== "lte" && op !== "gte" && op !== "in" && op !== "includes") {
    return null;
  }
  try {
    const value: unknown = JSON.parse(raw.slice(secondColon + 1));
    return { field, op, value };
  } catch {
    return null;
  }
}
