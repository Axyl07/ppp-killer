import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { describe, expect, it } from "vitest";
import { applyMigrations, type SqlExecutor } from "../src/migrate.ts";
import * as schema from "../src/schema.ts";
import { computeSeedChecksum, purgeSeedData, seedDatabase } from "../src/seed/seed-core.ts";

function makeExecutor(pg: PGlite): SqlExecutor {
  return {
    async exec(sqlText: string) {
      await pg.exec(sqlText);
    },
    async queryRows<T extends Record<string, unknown>>(sqlText: string, params?: unknown[]) {
      const res = await pg.query<T>(sqlText, params);
      return res.rows;
    },
  };
}

describe("@rig/db seed idempotency & purge-seed", () => {
  it("produces identical row counts and SHA-256 checksum when seeded twice, and purge leaves 0 seed rows", async () => {
    const pg = new PGlite();
    try {
      await applyMigrations(makeExecutor(pg));
      const db = drizzle(pg, { schema });

      const firstSummary = await seedDatabase(db, {
        nowIso: "2026-11-01T12:00:00+05:30",
        partLimit: 12,
      });
      const firstCheck = await computeSeedChecksum(db);

      expect(firstSummary.parts).toBe(12);
      expect(firstSummary.listings).toBeGreaterThanOrEqual(24);
      expect(firstCheck.counts.openObservations).toBe(firstSummary.listings);
      expect(firstSummary.dailyRollups).toBe(12 * 120);

      // Seed a second time and verify exact idempotency
      await seedDatabase(db, {
        nowIso: "2026-11-01T12:00:00+05:30",
        partLimit: 12,
      });
      const secondCheck = await computeSeedChecksum(db);

      expect(secondCheck.counts).toEqual(firstCheck.counts);
      expect(secondCheck.sha256).toBe(firstCheck.sha256);

      // Insert a non-seed ('scrape') listing and verify purgeSeedData preserves it
      await pg.exec(`
        INSERT INTO listings (retailer_id, retailer_sku, url, title_raw, part_id, match_method, match_status, price_inr, stock, source, first_seen_at, last_seen_at)
        VALUES ('primeabgb', 'LIVE-SKU-1', 'https://www.primeabgb.com/live/1', 'Live Scraped CPU', 'cpu-amd-r5-5500', 'mpn', 'auto', 7999, 'in_stock', 'scrape', now(), now());
      `);

      const purged = await purgeSeedData(db);
      expect(purged.listings).toBe(firstSummary.listings);
      expect(purged.observations).toBe(firstSummary.observations);
      expect(purged.daily).toBe(firstSummary.dailyRollups);

      const remainingSeed = await pg.query<{ c: number }>(
        `SELECT (
          (SELECT count(*) FROM listings WHERE source = 'seed') +
          (SELECT count(*) FROM price_observations WHERE source = 'seed') +
          (SELECT count(*) FROM part_price_daily WHERE source = 'seed')
        )::int AS c`,
      );
      expect(remainingSeed.rows[0]?.c).toBe(0);

      const remainingScrape = await pg.query<{ c: number }>(
        "SELECT count(*)::int AS c FROM listings WHERE source = 'scrape'",
      );
      expect(remainingScrape.rows[0]?.c).toBe(1);
    } finally {
      await pg.close();
    }
  }, 25_000);
});
