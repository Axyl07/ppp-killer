import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  type CatalogPart,
  CatalogPartSchema,
  CORE_CATEGORIES,
  getMissingPrimaryFields,
  getPrimaryFieldTotalCount,
  PART_CATEGORIES,
  type PartCategory,
} from "@rig/schema";
import { z } from "zod";

const ROOT = process.cwd();

const BrandSchema = z.object({
  id: z
    .string()
    .min(1)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
});

const RetailerSeedSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  baseUrl: z.string().url(),
  platform: z.enum(["woocommerce", "opencart", "shopify", "custom"]),
  enabled: z.boolean(),
  runner: z.enum(["github", "local"]).optional(),
  minDelayMs: z.number().int().min(1000),
  notes: z.string().optional(),
});

const HeartbeatSchema = z.object({
  lastHeartbeatAt: z.string().datetime({ offset: true }),
  note: z.string().min(1),
});

const IdsLockSchema = z.record(z.string(), z.number().int().positive());
const SeedPricesSchema = z.record(z.string(), z.number().int().min(100).max(1_000_000));

function readJson<T>(relPath: string, schema: z.ZodType<T>): T {
  const fullPath = join(ROOT, relPath);
  if (!existsSync(fullPath)) {
    throw new Error(`Missing required data file: ${relPath}`);
  }
  return schema.parse(JSON.parse(readFileSync(fullPath, "utf8")));
}

const brands = readJson("data/brands.json", z.array(BrandSchema).min(10));
const brandIds = new Set<string>();
for (const b of brands) {
  if (brandIds.has(b.id)) throw new Error(`Duplicate brand id: ${b.id}`);
  brandIds.add(b.id);
}

const retailers = readJson("data/retailers.json", z.array(RetailerSeedSchema).min(2));
const retailerIds = new Set<string>();
for (const r of retailers) {
  if (retailerIds.has(r.id)) throw new Error(`Duplicate retailer id: ${r.id}`);
  retailerIds.add(r.id);
}

readJson("data/status/heartbeat.json", HeartbeatSchema);
const idsLock = readJson("data/catalog/ids.lock.json", IdsLockSchema);
const seedPrices = readJson("data/seed-prices.json", SeedPricesSchema);

const allParts: CatalogPart[] = [];
const seenIds = new Set<string>();
const seenShortIds = new Set<number>();
const seenMpns = new Map<string, string>();
const coverageByCat: Record<string, { parts: number; filled: number; total: number }> = {};

for (const category of PART_CATEGORIES) {
  const raw = readJson(`data/catalog/${category}.json`, z.array(CatalogPartSchema).min(1));
  let filled = 0;
  let total = 0;

  for (const part of raw) {
    if (part.category !== category) {
      throw new Error(
        `Part ${part.id} in ${category}.json has mismatched category ${part.category}`,
      );
    }
    if (!brandIds.has(part.brandId)) {
      throw new Error(`Part ${part.id} references unknown brandId: ${part.brandId}`);
    }
    if (seenIds.has(part.id)) throw new Error(`Duplicate part id: ${part.id}`);
    seenIds.add(part.id);

    if (seenShortIds.has(part.shortId)) throw new Error(`Duplicate shortId: ${part.shortId}`);
    seenShortIds.add(part.shortId);

    const locked = idsLock[part.id];
    if (locked !== part.shortId) {
      throw new Error(
        `ids.lock.json mismatch for ${part.id}: locked=${locked ?? "missing"}, part=${part.shortId}`,
      );
    }

    if (seedPrices[part.id] === undefined) {
      throw new Error(`Missing base price in data/seed-prices.json for ${part.id}`);
    }

    for (const mpn of part.mpns) {
      const prev = seenMpns.get(mpn);
      if (prev) throw new Error(`Duplicate MPN ${mpn} on ${part.id} and ${prev}`);
      seenMpns.set(mpn, part.id);
    }

    const missing = getMissingPrimaryFields(part);
    const totalFields = getPrimaryFieldTotalCount(part);
    filled += totalFields - missing.length;
    total += totalFields;

    if (part.specConfidence === "sourced" || part.specConfidence === "verified") {
      if (missing.length > 0) {
        throw new Error(
          `Part ${part.id} has confidence=${part.specConfidence} but missing primary fields: ${missing.join(", ")}`,
        );
      }
      if (part.specSources.length === 0) {
        throw new Error(`Part ${part.id} has confidence=${part.specConfidence} with 0 specSources`);
      }
    }

    allParts.push(part);
  }

  coverageByCat[category] = { parts: raw.length, filled, total };
}

// Append-only lock check: every locked slug must still exist
for (const [slug, lockedId] of Object.entries(idsLock)) {
  if (!seenIds.has(slug)) {
    throw new Error(
      `Append-only ids.lock.json violation: locked slug ${slug} (${lockedId}) missing from catalog`,
    );
  }
}

// Verify Core 8 primary-field fill >= 90%
let coreFilled = 0;
let coreTotal = 0;
for (const cat of CORE_CATEGORIES) {
  const c = coverageByCat[cat];
  if (c) {
    coreFilled += c.filled;
    coreTotal += c.total;
  }
}
const coreFillPct = (coreFilled / coreTotal) * 100;
if (coreFillPct < 90) {
  throw new Error(`Core 8 primary-field fill ${coreFillPct.toFixed(1)}% < 90% minimum`);
}

// Verify named E2E scenario parts required by §8 & M3
const byId = new Map(allParts.map((p) => [p.id, p]));
const requiredScenarios: Array<{ id: string; desc: string; check: (p: CatalogPart) => boolean }> = [
  {
    id: "case-antec-nx292",
    desc: "compact ATX case with 160 mm PSU limit",
    check: (p) =>
      p.category === "case" &&
      p.specs.max_psu_length_mm === 160 &&
      (p.specs.mobo_form_factors?.includes("ATX") ?? false),
  },
  {
    id: "psu-corsair-hx1000i-atx31",
    desc: "long 180 mm ATX 3.1 PSU",
    check: (p) =>
      p.category === "psu" && p.specs.length_mm === 180 && p.specs.atx_version === "3.1",
  },
  {
    id: "case-corsair-4000d-airflow",
    desc: "front-360mm radiator case with front-rad GPU length constraint",
    check: (p) =>
      p.category === "case" &&
      (p.specs.radiator_support?.front.includes(360) ?? false) &&
      !(p.specs.radiator_support?.top.includes(360) ?? false) &&
      p.specs.max_gpu_length_front_rad_mm !== null,
  },
  {
    id: "gpu-asus-tuf-rtx-5080-oc-16g",
    desc: "3.5+ slot long GPU",
    check: (p) => p.category === "gpu" && (p.specs.slots ?? 0) >= 3.5,
  },
  {
    id: "case-cm-nr200p",
    desc: "SFX-only Mini-ITX case",
    check: (p) =>
      p.category === "case" &&
      !(p.specs.psu_form_factors?.includes("ATX") ?? true) &&
      (p.specs.mobo_form_factors?.includes("Mini-ITX") ?? false),
  },
  {
    id: "cpu-intel-i5-14400f",
    desc: "F-SKU CPU without iGPU",
    check: (p) => p.category === "cpu" && p.specs.igpu === false,
  },
  {
    id: "mobo-msi-b650m-gaming-plus-wifi",
    desc: "B-series board needing BIOS update for Ryzen 9000",
    check: (p) =>
      p.category === "motherboard" &&
      (p.specs.cpu_support?.some((s) => s.family === "Ryzen 9000" && !s.out_of_box) ?? false),
  },
  {
    id: "mobo-msi-pro-b650m-a-wifi",
    desc: "4-DIMM DDR5 board",
    check: (p) =>
      p.category === "motherboard" && p.specs.dimm_slots === 4 && p.specs.memory_type === "DDR5",
  },
  {
    id: "ups-apc-bx600c-in",
    desc: "stepped-sine 600VA UPS",
    check: (p) => p.category === "ups" && p.specs.va === 600 && p.specs.waveform === "stepped_sine",
  },
  {
    id: "case-ant-esports-ice-100-tg",
    desc: "unverified case with null primary clearances",
    check: (p) =>
      p.category === "case" &&
      p.specConfidence === "unverified" &&
      p.specs.max_psu_length_mm === null,
  },
];

for (const sc of requiredScenarios) {
  const part = byId.get(sc.id);
  if (!part || !sc.check(part)) {
    throw new Error(`Required E2E scenario part failed check: ${sc.id} (${sc.desc})`);
  }
}

console.log(
  `data:validate passed: ${allParts.length} parts, ${brands.length} brands, ${retailers.length} retailers (${retailers.filter((r) => r.enabled).length} enabled), Core 8 primary fill ${coreFillPct.toFixed(1)}%.`,
);
for (const cat of PART_CATEGORIES as readonly PartCategory[]) {
  const c = coverageByCat[cat];
  if (c) {
    const pct = ((c.filled / c.total) * 100).toFixed(1);
    console.log(
      `  - ${cat.padEnd(12)} ${String(c.parts).padStart(3)} parts · primary fill ${pct}%`,
    );
  }
}
