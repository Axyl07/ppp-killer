import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const ratchetPath = join(ROOT, ".test-ratchet.json");
const ratchet = JSON.parse(readFileSync(ratchetPath, "utf8"));
const reportFile = join(tmpdir(), `rigcraft-vitest-ratchet-${process.pid}.json`);

try {
  execFileSync("pnpm", ["exec", "vitest", "run", "--reporter=json", `--outputFile=${reportFile}`], {
    cwd: ROOT,
    env: { ...process.env, TZ: "Asia/Kolkata" },
    stdio: "pipe",
    maxBuffer: 20 * 1024 * 1024,
  });
} catch (err) {
  console.error(
    "Test ratchet: vitest run exited non-zero:",
    err instanceof Error ? err.message : err,
  );
  rmSync(reportFile, { force: true });
  process.exit(1);
}

const report = JSON.parse(readFileSync(reportFile, "utf8"));
rmSync(reportFile, { force: true });

const countsByPkg = {};
let skippedOrTodo = 0;

for (const fileResult of report.testResults ?? []) {
  const rel = relative(ROOT, fileResult.name);
  const match = rel.match(/^packages\/([^/]+)\//);
  const pkgKey = match ? `@rig/${match[1]}` : "root";
  countsByPkg[pkgKey] = countsByPkg[pkgKey] ?? 0;

  for (const assertion of fileResult.assertionResults ?? []) {
    if (assertion.status === "passed") {
      countsByPkg[pkgKey] += 1;
    } else if (
      assertion.status === "pending" ||
      assertion.status === "skipped" ||
      assertion.status === "todo"
    ) {
      skippedOrTodo += 1;
    }
  }
}

const failures = [];
if (!report.success) {
  failures.push("Vitest suite did not succeed.");
}
if (skippedOrTodo > 0) {
  failures.push(`Found ${skippedOrTodo} skipped/todo tests (0 allowed).`);
}

for (const [pkg, minCount] of Object.entries(ratchet.minTests ?? {})) {
  const actual = countsByPkg[pkg] ?? 0;
  if (actual < minCount) {
    failures.push(`${pkg}: passed ${actual} < ratchet minimum ${minCount}`);
  }
}

if (failures.length > 0) {
  console.error(`Test ratchet failed:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}

console.log("Test ratchet passed:", JSON.stringify(countsByPkg));
