import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { evaluateBuild, resolveBuild } from "@rig/engine";
import { type CatalogPart, CatalogPartSchema, PART_CATEGORIES } from "@rig/schema";
import { describe, expect, it } from "vitest";
import { FeaturedBuildSchema } from "../src/index.ts";

const ROOT = join(import.meta.dirname, "../../..");

function loadPartMap(): Map<string, CatalogPart> {
  const map = new Map<string, CatalogPart>();
  for (const cat of PART_CATEGORIES) {
    const rawArr = JSON.parse(
      readFileSync(join(ROOT, `data/catalog/${cat}.json`), "utf8"),
    ) as unknown[];
    for (const raw of rawArr) {
      const part = CatalogPartSchema.parse(raw);
      map.set(part.id, part);
    }
  }
  return map;
}

describe("Featured India Builds (data/featured/*.json)", () => {
  it("contains all 8 curated builds (₹50k, ₹80k, ₹1.2L, ₹2L × Gaming/Creator) with 0 errors and 0 primary unverified", () => {
    const partMap = loadPartMap();
    const dir = join(ROOT, "data/featured");
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort();

    expect(files.length).toBe(8);

    const tierBudgets = new Set<string>();
    for (const file of files) {
      const parsed = FeaturedBuildSchema.parse(JSON.parse(readFileSync(join(dir, file), "utf8")));
      tierBudgets.add(`${parsed.tier}-${parsed.targetBudgetInr}`);

      const resolved = resolveBuild(parsed.build, partMap);
      const evaluation = evaluateBuild(resolved);
      const errors = evaluation.issues.filter((i) => i.severity === "error");
      const primaryUnverified = evaluation.issues.filter(
        (i) => i.ruleClass === "primary" && i.severity === "unverified",
      );

      expect(errors, `Errors in ${parsed.id}`).toEqual([]);
      expect(primaryUnverified, `Primary unverified in ${parsed.id}`).toEqual([]);
    }

    for (const tier of ["gaming", "creator"]) {
      for (const budget of [50_000, 80_000, 120_000, 200_000]) {
        expect(tierBudgets.has(`${tier}-${budget}`)).toBe(true);
      }
    }
  });
});
