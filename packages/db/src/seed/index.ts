import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDb } from "../client.ts";
import { retailers } from "../schema.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = join(__dirname, "../../../..");

interface RetailerSeed {
  id: string;
  name: string;
  baseUrl: string;
  platform: "woocommerce" | "opencart" | "shopify" | "custom";
  enabled: boolean;
  minDelayMs: number;
  notes?: string;
}

async function main() {
  const raw = readFileSync(join(ROOT_DIR, "data/retailers.json"), "utf8");
  const rows: RetailerSeed[] = JSON.parse(raw);

  const { db, close } = createDb();
  try {
    for (const r of rows) {
      await db
        .insert(retailers)
        .values({
          id: r.id,
          name: r.name,
          baseUrl: r.baseUrl,
          platform: r.platform,
          enabled: r.enabled,
          minDelayMs: r.minDelayMs,
          notes: r.notes ?? null,
        })
        .onConflictDoUpdate({
          target: retailers.id,
          set: {
            name: r.name,
            baseUrl: r.baseUrl,
            platform: r.platform,
            enabled: r.enabled,
            minDelayMs: r.minDelayMs,
            notes: r.notes ?? null,
          },
        });
    }
    console.log(`Seeded ${rows.length} retailers idempotently (M0 baseline).`);
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
