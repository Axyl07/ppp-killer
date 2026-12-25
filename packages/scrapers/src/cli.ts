import { join } from "node:path";
import { createDb, type PgDb } from "@rig/db";
import { getAdapterById, V1_ADAPTERS } from "./adapters/index.ts";
import {
  loadCuratedCatalog,
  loadEnabledRetailerIds,
  loadMatchOverrides,
  loadRetailerIdsByRunner,
  REPO_ROOT,
} from "./catalog-loader.ts";
import { formatDryRunSummary, runAllAdapters } from "./ingest.ts";
import { PoliteHttp } from "./polite-http.ts";
import type { RetailerId, StoreAdapter } from "./types.ts";

function parseArgs(argv: string[]) {
  let store: string | null = null;
  let runner: "github" | "local" | null = null;
  let all = false;
  let dryRun = false;
  let fixtures = false;
  let record = false;
  let noRevalidate = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--all") all = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--fixtures") fixtures = true;
    else if (arg === "--record") record = true;
    else if (arg === "--no-revalidate") noRevalidate = true;
    else if (arg === "--store") {
      store = argv[i + 1] ?? null;
      i += 1;
    } else if (arg === "--runner") {
      const val = argv[i + 1];
      if (val === "github" || val === "local") {
        runner = val;
      } else {
        console.error(`Invalid --runner value: ${val ?? ""} (expected github or local)`);
        process.exit(1);
      }
      i += 1;
    }
  }

  return { store, runner, all, dryRun, fixtures, record, noRevalidate };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let adapters: StoreAdapter[] = [];

  if (args.all) {
    const enabledIds = loadEnabledRetailerIds();
    adapters = V1_ADAPTERS.filter((a) => enabledIds.has(a.id));
  } else if (args.runner) {
    const runnerIds = loadRetailerIdsByRunner(args.runner);
    adapters = V1_ADAPTERS.filter((a) => runnerIds.has(a.id));
  } else if (args.store) {
    const found = getAdapterById(args.store as RetailerId);
    if (!found) {
      console.error(`Unknown store adapter: ${args.store}`);
      process.exit(1);
    }
    adapters = [found];
  } else {
    console.error(
      "Usage: pnpm scrape (--store <id> | --runner <github|local> | --all) [--dry-run] [--fixtures] [--record] [--no-revalidate]",
    );
    process.exit(1);
  }

  const catalog = loadCuratedCatalog();
  const overrides = loadMatchOverrides();
  const fixturesDir = args.fixtures
    ? join(REPO_ROOT, "packages/scrapers/test/fixtures")
    : undefined;
  const recordDir = args.record ? join(REPO_ROOT, "packages/scrapers/test/fixtures") : undefined;

  const now = process.env.APP_NOW ? new Date(process.env.APP_NOW) : new Date();
  const dbHandle = args.dryRun ? null : createDb(undefined, { preferPg: true });

  try {
    const results = await runAllAdapters(
      (dbHandle?.db ?? null) as unknown as PgDb,
      adapters,
      catalog,
      (adapter) =>
        new PoliteHttp({
          minDelayMs: adapter.minDelayMs,
          fixturesDir,
          recordDir,
          disableSleep: Boolean(fixturesDir),
        }),
      {
        now,
        dryRun: args.dryRun,
        autoCatalog: !args.fixtures,
        overrides,
        revalidateUrl: args.noRevalidate ? undefined : process.env.APP_URL,
        revalidateSecret: args.noRevalidate ? undefined : process.env.REVALIDATE_SECRET,
        stepSummaryPath: process.env.GITHUB_STEP_SUMMARY,
      },
    );

    console.log(formatDryRunSummary(results));
    const hardFailed = results.some((r) => r.status === "failed");
    if (hardFailed) process.exit(1);
  } finally {
    if (dbHandle) await dbHandle.close();
  }
}

await main();
