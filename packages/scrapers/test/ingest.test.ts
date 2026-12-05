import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import {
  applyMigrations,
  brands,
  listings,
  type PgDb,
  partPriceDaily,
  parts,
  priceObservations,
  retailers,
  type SqlExecutor,
  scrapeRuns,
} from "@rig/db";
import * as dbSchema from "@rig/db/schema";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { describe, expect, it } from "vitest";
import {
  BlockedError,
  elitehubsAdapter,
  ingestStoreRun,
  loadCuratedCatalog,
  mdcomputersAdapter,
  PoliteHttp,
  primeabgbAdapter,
  REPO_ROOT,
  runAllAdapters,
  type StoreAdapter,
  vedantAdapter,
  vishalperipheralsAdapter,
} from "../src/index.ts";

const FIXTURES_DIR = join(REPO_ROOT, "packages/scrapers/test/fixtures");

function makePgliteExecutor(pg: PGlite): SqlExecutor {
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

async function createBootstrappedPglite() {
  const client = new PGlite();
  await applyMigrations(makePgliteExecutor(client));
  const db = drizzle(client, { schema: dbSchema }) as unknown as PgDb;

  const brandRows = JSON.parse(readFileSync(join(REPO_ROOT, "data/brands.json"), "utf8")) as Array<{
    id: string;
    name: string;
  }>;
  await db.insert(brands).values(brandRows.map((b) => ({ id: b.id, name: b.name })));

  const retailerRows = JSON.parse(
    readFileSync(join(REPO_ROOT, "data/retailers.json"), "utf8"),
  ) as Array<{
    id: string;
    name: string;
    baseUrl: string;
    platform: "woocommerce" | "opencart" | "shopify" | "custom";
    enabled: boolean;
    minDelayMs: number;
    notes?: string;
  }>;
  await db.insert(retailers).values(
    retailerRows.map((r) => ({
      id: r.id,
      name: r.name,
      baseUrl: r.baseUrl,
      platform: r.platform,
      enabled: r.enabled,
      minDelayMs: r.minDelayMs,
      notes: r.notes ?? null,
    })),
  );

  const catalog = loadCuratedCatalog();
  await db.insert(parts).values(
    catalog.map((p) => ({
      id: p.id,
      shortId: p.shortId,
      category: p.category,
      brandId: p.brandId,
      name: p.name,
      series: p.series,
      mpns: p.mpns,
      releaseYear: p.releaseYear,
      specVersion: p.specVersion,
      specConfidence: p.specConfidence,
      specSources: p.specSources,
      perf: p.perf ?? null,
      status: p.status,
      specs: p.specs,
    })),
  );

  return { client, db, catalog };
}

describe("@rig/scrapers ingest pipeline on PGlite", () => {
  it("handles initial ingest, idempotent rerun, price change-point, suspect flow, miss deactivation, degraded gate, and adapter isolation", async () => {
    const { client, db, catalog } = await createBootstrappedPglite();
    try {
      const http = new PoliteHttp({ fixturesDir: FIXTURES_DIR, disableSleep: true });
      const t1 = new Date("2026-11-01T06:30:00Z");

      // 1) Initial ingest of PrimeABGB fixture set
      const r1 = await ingestStoreRun(db, primeabgbAdapter, catalog, http, { now: t1 });
      expect(r1.status).toBe("ok");
      expect(r1.listingsParsed).toBe(24);
      expect(r1.listingsMatched).toBeGreaterThanOrEqual(19);
      expect(r1.priceChanges).toBe(r1.listingsMatched);

      const obsAfterR1 = await db.select().from(priceObservations);
      expect(obsAfterR1.length).toBe(r1.listingsMatched);

      // Daily rollup rows written for today IST
      const dailyAfterR1 = await db.select().from(partPriceDaily);
      expect(dailyAfterR1.length).toBe(r1.listingsMatched);

      // 2) Rerun of identical input -> 0 new price observations
      const t2 = new Date("2026-11-01T12:30:00Z");
      const r2 = await ingestStoreRun(db, primeabgbAdapter, catalog, http, { now: t2 });
      expect(r2.status).toBe("ok");
      expect(r2.priceChanges).toBe(0);
      const obsAfterR2 = await db.select().from(priceObservations);
      expect(obsAfterR2.length).toBe(obsAfterR1.length);

      // 3) Moderate price change on 1 SKU (₹18,299 -> ₹17,499) -> exactly 1 closed + 1 opened
      const t3 = new Date("2026-11-02T06:30:00Z");
      const modAdapter: StoreAdapter = {
        ...primeabgbAdapter,
        parse(page) {
          return primeabgbAdapter
            .parse(page)
            .map((item) =>
              item.retailerSku === "100-100001015BOX" ? { ...item, priceInr: 17499 } : item,
            );
        },
      };
      const r3 = await ingestStoreRun(db, modAdapter, catalog, http, { now: t3 });
      expect(r3.status).toBe("ok");
      expect(r3.priceChanges).toBe(1);
      const listing7600 = await db
        .select()
        .from(listings)
        .where(eq(listings.retailerSku, "100-100001015BOX"));
      const listing7600Id = listing7600[0]?.id as number;
      const obs7600 = await db
        .select()
        .from(priceObservations)
        .where(eq(priceObservations.listingId, listing7600Id));
      expect(obs7600).toHaveLength(2);
      expect(obs7600.filter((o) => o.validTo !== null)).toHaveLength(1);
      expect(obs7600.filter((o) => o.validTo === null)).toHaveLength(1);

      // 4) >60% suspect price spike (₹17,499 -> ₹3,000) sets price_flag='suspect' and does NOT pollute observations
      const t4 = new Date("2026-11-02T12:30:00Z");
      const suspectAdapter: StoreAdapter = {
        ...primeabgbAdapter,
        parse(page) {
          return primeabgbAdapter
            .parse(page)
            .map((item) =>
              item.retailerSku === "100-100001015BOX" ? { ...item, priceInr: 3000 } : item,
            );
        },
      };
      const r4 = await ingestStoreRun(db, suspectAdapter, catalog, http, { now: t4 });
      expect(r4.status).toBe("ok");
      expect(r4.suspectCount).toBe(1);
      expect(r4.priceChanges).toBe(0);
      const flaggedRow = await db
        .select()
        .from(listings)
        .where(eq(listings.retailerSku, "100-100001015BOX"));
      expect(flaggedRow[0]?.priceFlag).toBe("suspect");

      // Next run confirming the same ₹3,000 clears suspect flag and records observation
      const t5 = new Date("2026-11-02T18:30:00Z");
      const r5 = await ingestStoreRun(db, suspectAdapter, catalog, http, { now: t5 });
      expect(r5.suspectCount).toBe(0);
      expect(r5.priceChanges).toBe(1);

      // 5) Missing SKU for 3 consecutive runs sets is_active = false
      const dropSkuAdapter: StoreAdapter = {
        ...primeabgbAdapter,
        parse(page) {
          return primeabgbAdapter
            .parse(page)
            .filter((item) => item.retailerSku !== "100-100000927BOX");
        },
      };
      await ingestStoreRun(db, dropSkuAdapter, catalog, http, {
        now: new Date("2026-11-03T06:00:00Z"),
      });
      await ingestStoreRun(db, dropSkuAdapter, catalog, http, {
        now: new Date("2026-11-03T12:00:00Z"),
      });
      const stillActive = await db
        .select()
        .from(listings)
        .where(eq(listings.retailerSku, "100-100000927BOX"));
      expect(stillActive[0]?.isActive).toBe(true);
      expect(stillActive[0]?.missCount).toBe(2);

      const rMiss3 = await ingestStoreRun(db, dropSkuAdapter, catalog, http, {
        now: new Date("2026-11-03T18:00:00Z"),
      });
      expect(rMiss3.deactivatedCount).toBe(1);
      const deactivated = await db
        .select()
        .from(listings)
        .where(eq(listings.retailerSku, "100-100000927BOX"));
      expect(deactivated[0]?.isActive).toBe(false);
      expect(deactivated[0]?.missCount).toBe(3);

      // 6) Broken-layout fixture trips health gate -> status='degraded', 0 writes
      const brokenPrimeAdapter: StoreAdapter = {
        ...primeabgbAdapter,
        categories: [
          {
            category: "cpu",
            url: "fixture://primeabgb/broken-layout.json",
            fixtureFiles: ["broken-layout.json"],
          },
        ],
      };
      const obsBeforeBroken = (await db.select().from(priceObservations)).length;
      const rBroken = await ingestStoreRun(db, brokenPrimeAdapter, catalog, http, {
        now: new Date("2026-11-04T06:00:00Z"),
      });
      expect(rBroken.status).toBe("degraded");
      expect(rBroken.listingsParsed).toBe(0);
      expect((await db.select().from(priceObservations)).length).toBe(obsBeforeBroken);

      // 7) One adapter throwing BlockedError does NOT stop MDComputers from completing cleanly
      const blockedAdapter: StoreAdapter = {
        ...primeabgbAdapter,
        listPages() {
          return {
            [Symbol.asyncIterator]() {
              return {
                async next() {
                  throw new BlockedError("403 challenge", 403, "https://www.primeabgb.com/wp-json");
                },
              };
            },
          };
        },
      };
      const multiResults = await runAllAdapters(
        db,
        [blockedAdapter, mdcomputersAdapter],
        catalog,
        () => new PoliteHttp({ fixturesDir: FIXTURES_DIR, disableSleep: true }),
        { now: new Date("2026-11-04T12:00:00Z") },
      );
      expect(multiResults).toHaveLength(2);
      expect(multiResults[0]?.status).toBe("blocked");
      expect(multiResults[1]?.status).toBe("ok");
      expect(multiResults[1]?.listingsParsed).toBe(23);

      const runs = await db.select().from(scrapeRuns);
      expect(runs.some((r) => r.retailerId === "primeabgb" && r.status === "degraded")).toBe(true);
      expect(runs.some((r) => r.retailerId === "primeabgb" && r.status === "blocked")).toBe(true);
      expect(runs.some((r) => r.retailerId === "mdcomputers" && r.status === "ok")).toBe(true);
    } finally {
      await client.close();
    }
  }, 25_000);

  it("ingests Vedant Computers fixtures end-to-end and trips health gate on broken layout", async () => {
    const { client, db } = await createBootstrappedPglite();
    try {
      const catalog = loadCuratedCatalog();
      const http = new PoliteHttp({ fixturesDir: FIXTURES_DIR, disableSleep: true });

      const r1 = await ingestStoreRun(db, vedantAdapter, catalog, http, {
        now: new Date("2026-11-01T06:00:00Z"),
      });
      expect(r1.status).toBe("ok");
      expect(r1.listingsParsed).toBe(24);
      expect(r1.listingsMatched).toBeGreaterThanOrEqual(20);
      expect(r1.priceChanges).toBe(r1.listingsMatched);

      // Identical rerun produces 0 new observations
      const r2 = await ingestStoreRun(db, vedantAdapter, catalog, http, {
        now: new Date("2026-11-01T12:00:00Z"),
      });
      expect(r2.status).toBe("ok");
      expect(r2.priceChanges).toBe(0);

      // Broken-layout fixture trips health gate -> degraded + 0 writes
      const brokenVedant: StoreAdapter = {
        ...vedantAdapter,
        categories: [
          {
            category: "cpu",
            url: "fixture://vedant/broken-layout.html",
            fixtureFiles: ["broken-layout.html"],
          },
        ],
      };
      const obsBefore = (await db.select().from(priceObservations)).length;
      const rBroken = await ingestStoreRun(db, brokenVedant, catalog, http, {
        now: new Date("2026-11-02T06:00:00Z"),
      });
      expect(rBroken.status).toBe("degraded");
      expect(rBroken.listingsParsed).toBe(0);
      expect((await db.select().from(priceObservations)).length).toBe(obsBefore);
    } finally {
      await client.close();
    }
  }, 20_000);

  it("ingests Vishal Peripherals & EliteHubs Shopify fixtures end-to-end and trips health gate on broken layout", async () => {
    const { client, db, catalog } = await createBootstrappedPglite();
    try {
      const http = new PoliteHttp({ fixturesDir: FIXTURES_DIR, disableSleep: true });

      // 1) Vishal Peripherals initial ingest + idempotent rerun + broken-layout gate
      const vp1 = await ingestStoreRun(db, vishalperipheralsAdapter, catalog, http, {
        now: new Date("2026-11-01T06:00:00Z"),
      });
      expect(vp1.status).toBe("ok");
      expect(vp1.listingsParsed).toBe(24);
      expect(vp1.listingsMatched).toBeGreaterThanOrEqual(22);
      expect(vp1.priceChanges).toBe(vp1.listingsMatched);

      const vp2 = await ingestStoreRun(db, vishalperipheralsAdapter, catalog, http, {
        now: new Date("2026-11-01T12:00:00Z"),
      });
      expect(vp2.status).toBe("ok");
      expect(vp2.priceChanges).toBe(0);

      const brokenVp: StoreAdapter = {
        ...vishalperipheralsAdapter,
        categories: [
          {
            category: "cpu",
            url: "fixture://vishalperipherals/broken-layout.json",
            fixtureFiles: ["broken-layout.json"],
          },
        ],
      };
      const obsBeforeVpBroken = (await db.select().from(priceObservations)).length;
      const vpBroken = await ingestStoreRun(db, brokenVp, catalog, http, {
        now: new Date("2026-11-02T06:00:00Z"),
      });
      expect(vpBroken.status).toBe("degraded");
      expect(vpBroken.listingsParsed).toBe(0);
      expect((await db.select().from(priceObservations)).length).toBe(obsBeforeVpBroken);

      // 2) EliteHubs initial ingest + idempotent rerun + broken-layout gate
      const eh1 = await ingestStoreRun(db, elitehubsAdapter, catalog, http, {
        now: new Date("2026-11-01T06:05:00Z"),
      });
      expect(eh1.status).toBe("ok");
      expect(eh1.listingsParsed).toBe(23);
      expect(eh1.listingsMatched).toBeGreaterThanOrEqual(22);
      expect(eh1.priceChanges).toBe(eh1.listingsMatched);

      const eh2 = await ingestStoreRun(db, elitehubsAdapter, catalog, http, {
        now: new Date("2026-11-01T12:05:00Z"),
      });
      expect(eh2.status).toBe("ok");
      expect(eh2.priceChanges).toBe(0);

      const brokenEh: StoreAdapter = {
        ...elitehubsAdapter,
        categories: [
          {
            category: "cpu",
            url: "fixture://elitehubs/broken-layout.json",
            fixtureFiles: ["broken-layout.json"],
          },
        ],
      };
      const obsBeforeEhBroken = (await db.select().from(priceObservations)).length;
      const ehBroken = await ingestStoreRun(db, brokenEh, catalog, http, {
        now: new Date("2026-11-02T06:05:00Z"),
      });
      expect(ehBroken.status).toBe("degraded");
      expect(ehBroken.listingsParsed).toBe(0);
      expect((await db.select().from(priceObservations)).length).toBe(obsBeforeEhBroken);

      const runs = await db.select().from(scrapeRuns);
      expect(runs.some((r) => r.retailerId === "vishalperipherals" && r.status === "ok")).toBe(
        true,
      );
      expect(
        runs.some((r) => r.retailerId === "vishalperipherals" && r.status === "degraded"),
      ).toBe(true);
      expect(runs.some((r) => r.retailerId === "elitehubs" && r.status === "ok")).toBe(true);
      expect(runs.some((r) => r.retailerId === "elitehubs" && r.status === "degraded")).toBe(true);
    } finally {
      await client.close();
    }
  }, 25_000);
});
