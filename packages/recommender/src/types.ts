import type { BuildV1, CatalogPart } from "@rig/schema";

export const WORKLOADS = [
  "gaming_1080p",
  "gaming_1440p",
  "gaming_4k",
  "video_editing",
  "motion_3d",
  "dev_ai",
  "office",
] as const;

export type Workload = (typeof WORKLOADS)[number];

export type CpuVendorPreference = "any" | "amd" | "intel";

export interface RecommendOptions {
  monitor: boolean;
  ups: boolean;
  compact: boolean;
  wifi: boolean;
  cpuVendor: CpuVendorPreference;
}

export interface RecommendInput {
  budgetInr: number;
  workload: Workload;
  options: RecommendOptions;
}

export interface RecommenderOffer {
  retailerId: string;
  priceInr: number;
  stock: "in_stock" | "out_of_stock" | "preorder" | "unknown";
  seenAt: string;
  priceFlag?: string | null;
}

export type RecommenderPart = CatalogPart & {
  brand?: string;
  best?: RecommenderOffer | null;
  offers: RecommenderOffer[];
};

export interface RecommenderSnapshot {
  generatedAt: string;
  parts: RecommenderPart[];
}

export interface Explanation {
  slot: string;
  headline: string;
  detail: string;
}

export interface SolveOkResult {
  status: "ok";
  build: BuildV1;
  totalInr: number;
  coreScore: number;
  score: number;
  explanations: Explanation[];
  snapshotAt: string;
}

export interface SolveInfeasibleResult {
  status: "infeasible";
  minimumBudgetInr: number;
  closestBuild?: BuildV1;
  reason: string;
  snapshotAt: string;
}

export type SolveResult = SolveOkResult | SolveInfeasibleResult;
