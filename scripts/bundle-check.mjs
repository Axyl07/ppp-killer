import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const ROOT = process.cwd();
const CHUNKS_DIR = join(ROOT, "apps/web/.next/static/chunks");
const MAX_GZIP_BYTES = 250 * 1024; // 250 KB gz budget per execution-plan.html §14

function collectJsFiles(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collectJsFiles(full, acc);
    else if (full.endsWith(".js")) acc.push(full);
  }
  return acc;
}

const manifestPath = join(
  ROOT,
  "apps/web/.next/server/app/build/page_client-reference-manifest.js",
);
let routeFiles = [];

if (existsSync(manifestPath)) {
  const text = readFileSync(manifestPath, "utf8");
  const matches = new Set(text.match(/static\/chunks\/[a-zA-Z0-9._/-]+\.js/g) ?? []);
  for (const rel of matches) {
    const full = join(ROOT, "apps/web/.next", rel);
    if (existsSync(full)) routeFiles.push(full);
  }
}

if (routeFiles.length === 0) {
  routeFiles = collectJsFiles(CHUNKS_DIR);
}

let totalGzipBytes = 0;
for (const f of routeFiles) {
  totalGzipBytes += gzipSync(readFileSync(f)).length;
}

const kb = (totalGzipBytes / 1024).toFixed(1);
console.log(
  `/build JS bundle check: ${kb} KB gz across ${routeFiles.length} chunk(s) (cap 250.0 KB gz).`,
);

if (totalGzipBytes > MAX_GZIP_BYTES) {
  console.error(`Bundle size ${kb} KB gz exceeds 250 KB gz cap.`);
  process.exit(1);
}
