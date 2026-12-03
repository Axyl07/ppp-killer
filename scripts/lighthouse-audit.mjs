import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("../apps/web/node_modules/@playwright/test");

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function runCommand(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`${cmd} exited ${code}: ${stderr.slice(-800)}`));
    });
  });
}

async function waitForUrl(url, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const APP_PORT = 3198;
const CDP_PORT = 9229;
const BASE_URL = `http://127.0.0.1:${APP_PORT}`;
const ROUTES = ["/build", "/parts/gpu/gpu-msi-rtx-5070-ventus-2x-oc-12g"];
const RUNS = 3;

const srv = spawn(
  "pnpm",
  ["--filter", "@rig/web", "exec", "next", "start", "-H", "127.0.0.1", "-p", String(APP_PORT)],
  {
    env: {
      ...process.env,
      TZ: "Asia/Kolkata",
      DEMO_MODE: "1",
      APP_NOW: "2026-11-01T12:00:00+05:30",
    },
    stdio: "pipe",
  },
);

const browser = await chromium.launch({
  headless: true,
  args: [`--remote-debugging-port=${CDP_PORT}`],
});

let failed = false;
try {
  await Promise.all([
    waitForUrl(`${BASE_URL}/api/health`),
    waitForUrl(`http://127.0.0.1:${CDP_PORT}/json/version`),
  ]);

  // Warm Next.js routes once before measured runs
  for (const route of ROUTES) {
    await fetch(`${BASE_URL}${route}`);
  }

  for (const route of ROUTES) {
    const perfScores = [];
    const a11yScores = [];
    const clsValues = [];
    const lcpMsValues = [];

    for (let i = 1; i <= RUNS; i += 1) {
      const url = `${BASE_URL}${route}`;
      const jsonText = await runCommand(
        "pnpm",
        [
          "dlx",
          "lighthouse@12.6.1",
          url,
          `--port=${CDP_PORT}`,
          "--output=json",
          "--output-path=stdout",
          "--quiet",
          "--only-categories=performance,accessibility",
          "--form-factor=mobile",
        ],
        process.env,
      );

      const report = JSON.parse(jsonText);
      const perf = Math.round((report.categories.performance.score ?? 0) * 100);
      const a11y = Math.round((report.categories.accessibility.score ?? 0) * 100);
      const cls = Number(report.audits["cumulative-layout-shift"]?.numericValue ?? 0);
      const lcpMs = Math.round(
        Number(report.audits["largest-contentful-paint"]?.numericValue ?? 0),
      );

      perfScores.push(perf);
      a11yScores.push(a11y);
      clsValues.push(cls);
      lcpMsValues.push(lcpMs);
      console.log(
        `  [${route}] run ${i}/${RUNS}: perf=${perf}, a11y=${a11y}, cls=${cls.toFixed(4)}, lcp=${lcpMs}ms`,
      );
      if (a11y < 100) {
        for (const auditRef of report.categories.accessibility.auditRefs ?? []) {
          const audit = report.audits[auditRef.id];
          if (audit && audit.score !== null && audit.score < 1) {
            console.log(`    a11y issue: ${audit.id} — ${audit.title}`);
          }
        }
      }
    }

    const medPerf = median(perfScores);
    const medA11y = median(a11yScores);
    const medCls = median(clsValues);
    const medLcpMs = median(lcpMsValues);

    console.log(
      `MEDIAN [${route}]: Performance=${medPerf} (bar >=90), Accessibility=${medA11y} (bar =100), CLS=${medCls.toFixed(4)} (bar <0.05), LCP=${medLcpMs}ms (bar <2500ms)`,
    );

    if (medPerf < 90 || medA11y < 100 || medCls >= 0.05 || medLcpMs >= 2500) {
      failed = true;
      console.error(`FAILED Lighthouse bar on ${route}!`);
    }
  }
} finally {
  await browser.close();
  srv.kill("SIGTERM");
}

if (failed) process.exit(1);
console.log("Lighthouse mobile 3-run median gate PASSED on all routes.");
