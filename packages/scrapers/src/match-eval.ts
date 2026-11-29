import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PartCategory } from "@rig/schema";
import { loadCuratedCatalog, loadMatchOverrides, REPO_ROOT } from "./catalog-loader.ts";
import { CatalogMatcher } from "./matcher.ts";

export interface GoldenMatchRow {
  retailerId: string;
  retailerSku: string;
  category: PartCategory;
  title: string;
  mpn?: string;
  expectedPartId: string | null;
  expectedExcluded?: boolean;
  hardGateNegative?: boolean;
}

export interface MatchEvalReport {
  total: number;
  positiveTotal: number;
  autoMatched: number;
  autoCorrect: number;
  autoWrong: number;
  hardGateViolations: number;
  precision: number;
  recall: number;
  failures: string[];
}

export function evaluateGoldenMatches(goldenPath: string): MatchEvalReport {
  const catalog = loadCuratedCatalog();
  const overrides = loadMatchOverrides();
  const matcher = new CatalogMatcher(catalog, overrides);

  const lines = readFileSync(goldenPath, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));

  let positiveTotal = 0;
  let autoMatched = 0;
  let autoCorrect = 0;
  let autoWrong = 0;
  let hardGateViolations = 0;
  const failures: string[] = [];

  for (const line of lines) {
    const row = JSON.parse(line) as GoldenMatchRow;
    const isPositive = row.expectedPartId !== null && !row.expectedExcluded;
    if (isPositive) positiveTotal += 1;

    const decision = matcher.match(row.retailerId, {
      retailerSku: row.retailerSku,
      url: `https://example.in/${row.retailerSku}`,
      title: row.title,
      ...(row.mpn ? { mpn: row.mpn } : {}),
      stock: "in_stock",
      categoryHint: row.category,
    });

    if (row.hardGateNegative && (decision.status === "auto" || decision.status === "pending")) {
      hardGateViolations += 1;
      failures.push(
        `HARD-GATE VIOLATION: "${row.title}" matched ${decision.partId} (${decision.status}, score=${decision.score})`,
      );
    }

    if (decision.status === "auto" || decision.status === "confirmed") {
      autoMatched += 1;
      if (decision.partId === row.expectedPartId && !row.expectedExcluded) {
        autoCorrect += 1;
      } else {
        autoWrong += 1;
        failures.push(
          `FALSE AUTO: "${row.title}" -> got ${decision.partId} (expected ${row.expectedPartId ?? "null"}, stage=${decision.stage}, score=${decision.score})`,
        );
      }
    }
  }

  const precision = autoMatched > 0 ? autoCorrect / autoMatched : 1;
  const recall = positiveTotal > 0 ? autoCorrect / positiveTotal : 1;

  return {
    total: lines.length,
    positiveTotal,
    autoMatched,
    autoCorrect,
    autoWrong,
    hardGateViolations,
    precision,
    recall,
    failures,
  };
}

const isMain = process.argv[1]?.endsWith("match-eval.ts");
if (isMain) {
  const goldenPath = join(REPO_ROOT, "packages/scrapers/test/golden/matches.jsonl");
  const report = evaluateGoldenMatches(goldenPath);

  console.log(
    `match:eval (${report.total} rows, ${report.positiveTotal} positives): precision=${(report.precision * 100).toFixed(2)}% (bar >=99.00%), recall=${(report.recall * 100).toFixed(2)}% (bar >=75.00%), auto=${report.autoMatched} (ok=${report.autoCorrect}, wrong=${report.autoWrong}), hardGateViolations=${report.hardGateViolations}`,
  );

  if (report.failures.length > 0) {
    for (const f of report.failures.slice(0, 20)) {
      console.error(`  - ${f}`);
    }
  }

  if (
    report.total < 300 ||
    report.precision < 0.99 ||
    report.recall < 0.75 ||
    report.hardGateViolations > 0
  ) {
    process.exit(1);
  }
}
