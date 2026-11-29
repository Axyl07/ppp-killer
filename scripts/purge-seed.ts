import { createDb, listings, partPriceDaily, priceObservations } from "@rig/db";
import { eq } from "drizzle-orm";

async function main() {
  const { db, close } = createDb();
  try {
    const deletedDaily = await db
      .delete(partPriceDaily)
      .where(eq(partPriceDaily.source, "seed"))
      .returning({ partId: partPriceDaily.partId });
    const deletedObs = await db
      .delete(priceObservations)
      .where(eq(priceObservations.source, "seed"))
      .returning({ id: priceObservations.id });
    const deletedListings = await db
      .delete(listings)
      .where(eq(listings.source, "seed"))
      .returning({ id: listings.id });

    console.log(
      `Purged seed data: ${deletedDaily.length} part_price_daily, ${deletedObs.length} price_observations, ${deletedListings.length} listings.`,
    );
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error("purge-seed failed:", err);
  process.exit(1);
});
