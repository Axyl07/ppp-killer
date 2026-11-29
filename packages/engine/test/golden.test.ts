import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BuildV1Schema } from "@rig/schema";
import { describe, expect, it } from "vitest";
import { evaluateBuild, resolveBuild } from "../src/index.ts";
import { loadCatalogMap } from "./helpers.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const GOLDEN_DIR = join(__dirname, "golden");

interface GoldenCase {
  name: string;
  build: unknown;
  expectedStatus: "empty" | "ok" | "warnings" | "errors";
  expectedIssues: Array<{ ruleId: string; severity: string }>;
  expectedRadiatorPlacement?: "top" | "front" | "side" | "rear";
}

const files = readdirSync(GOLDEN_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort();

describe("Golden builds exact rule-set regression suite (12 realistic rigs)", () => {
  it("contains at least 12 golden build fixtures", () => {
    expect(files.length).toBeGreaterThanOrEqual(12);
  });

  const catalog = loadCatalogMap();

  for (const file of files) {
    const raw = JSON.parse(readFileSync(join(GOLDEN_DIR, file), "utf8")) as GoldenCase;
    it(`golden [${file}]: ${raw.name}`, () => {
      const parsedBuild = BuildV1Schema.parse(raw.build);
      const resolved = resolveBuild(parsedBuild, catalog);
      const evalRes = evaluateBuild(resolved);

      expect(evalRes.status).toBe(raw.expectedStatus);
      const actualSet = evalRes.issues
        .map((i) => ({ ruleId: i.ruleId, severity: i.severity }))
        .sort((a, b) => `${a.ruleId}:${a.severity}`.localeCompare(`${b.ruleId}:${b.severity}`));
      const expectedSet = [...raw.expectedIssues].sort((a, b) =>
        `${a.ruleId}:${a.severity}`.localeCompare(`${b.ruleId}:${b.severity}`),
      );
      expect(actualSet).toEqual(expectedSet);

      if (raw.expectedRadiatorPlacement) {
        expect(evalRes.radiatorPlacement).toBe(raw.expectedRadiatorPlacement);
      }
    });
  }
});
