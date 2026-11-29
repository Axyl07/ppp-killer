import { BuildV1Schema } from "@rig/schema";
import { z } from "zod";
import { WORKLOADS } from "./types.ts";

export const FeaturedBuildSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  tagline: z.string().min(1),
  tier: z.enum(["gaming", "creator"]),
  targetBudgetInr: z.number().int().positive(),
  workload: z.enum(WORKLOADS),
  highlights: z.array(z.string().min(1)).min(2).max(5),
  notes: z.string().min(1),
  build: BuildV1Schema,
});

export type FeaturedBuild = z.infer<typeof FeaturedBuildSchema>;
