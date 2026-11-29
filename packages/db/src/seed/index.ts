import { createDb } from "../client.ts";
import { computeSeedChecksum, seedDatabase } from "./seed-core.ts";

async function main() {
  const { db, close } = createDb();
  try {
    const summary = await seedDatabase(db);
    const check = await computeSeedChecksum(db);
    console.log(
      `Seeded cleanly: ${summary.brands} brands, ${summary.retailers} retailers, ${summary.parts} parts, ${summary.listings} listings, ${summary.observations} change-point observations, ${summary.dailyRollups} daily rollups (sha256=${check.sha256.slice(0, 12)}).`,
    );
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
