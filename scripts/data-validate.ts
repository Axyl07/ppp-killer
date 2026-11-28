import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const ROOT = process.cwd();

const RetailerSeedSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  baseUrl: z.string().url(),
  platform: z.enum(["woocommerce", "opencart", "shopify", "custom"]),
  enabled: z.boolean(),
  minDelayMs: z.number().int().min(1000),
  notes: z.string().optional(),
});

const HeartbeatSchema = z.object({
  lastHeartbeatAt: z.string().datetime({ offset: true }),
  note: z.string().min(1),
});

function validateJson<T>(relPath: string, schema: z.ZodType<T>): T {
  const fullPath = join(ROOT, relPath);
  if (!existsSync(fullPath)) {
    throw new Error(`Missing required data file: ${relPath}`);
  }
  const parsed = JSON.parse(readFileSync(fullPath, "utf8"));
  return schema.parse(parsed);
}

const retailers = validateJson("data/retailers.json", z.array(RetailerSeedSchema).min(2));
const seenRetailerIds = new Set<string>();
for (const r of retailers) {
  if (seenRetailerIds.has(r.id)) {
    throw new Error(`Duplicate retailer id: ${r.id}`);
  }
  seenRetailerIds.add(r.id);
}

validateJson("data/status/heartbeat.json", HeartbeatSchema);

console.log(
  `data:validate passed (${retailers.length} retailers, ${retailers.filter((r) => r.enabled).length} enabled).`,
);
