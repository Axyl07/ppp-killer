import { expect, test } from "@playwright/test";
import { createDb, type PgDb, scrapeRuns } from "@rig/db";
import { eq } from "drizzle-orm";
import {
  assertAccessible,
  assertCalmLayout,
  attachErrorListeners,
  installFrozenClock,
} from "./helpers/calm-layout";

test.describe("M4 /status page live scrape_runs telemetry", () => {
  test("renders live scrape_runs status, IST timestamp, and match % from DB cleanly", async ({
    page,
  }) => {
    const dbHandle = createDb();
    const pgDb = dbHandle.db as PgDb;
    const insertedIds: number[] = [];

    try {
      const inserted = await pgDb
        .insert(scrapeRuns)
        .values([
          {
            retailerId: "primeabgb",
            startedAt: new Date("2026-11-01T05:30:00Z"),
            finishedAt: new Date("2026-11-01T05:31:00Z"),
            status: "ok",
            pagesFetched: 3,
            listingsParsed: 24,
            listingsMatched: 22,
            listingsNew: 24,
            priceChanges: 22,
            suspectCount: 0,
            parserVersion: "primeabgb-woo-v1",
          },
          {
            retailerId: "mdcomputers",
            startedAt: new Date("2026-11-01T05:32:00Z"),
            finishedAt: new Date("2026-11-01T05:33:00Z"),
            status: "degraded",
            pagesFetched: 1,
            listingsParsed: 2,
            listingsMatched: 0,
            listingsNew: 0,
            priceChanges: 0,
            suspectCount: 0,
            parserVersion: "mdcomputers-opencart-v1",
            error: "Health gate tripped",
          },
        ])
        .returning({ id: scrapeRuns.id });
      for (const row of inserted) insertedIds.push(row.id);

      await installFrozenClock(page);
      const errors = attachErrorListeners(page);
      await page.goto("/status", { waitUntil: "domcontentloaded" });

      await expect(page.getByTestId("status-badge-primeabgb")).toHaveText("ok");
      await expect(page.getByTestId("status-row-primeabgb")).toContainText(
        "24 parsed · 22 matched (92%)",
      );
      await expect(page.getByTestId("status-row-primeabgb")).toContainText("IST");

      await expect(page.getByTestId("status-badge-mdcomputers")).toHaveText("degraded");
      await expect(page.getByTestId("status-row-mdcomputers")).toContainText(
        "2 parsed · 0 matched (0%)",
      );

      await assertCalmLayout(page);
      await assertAccessible(page);
      errors.assertClean();
    } finally {
      for (const id of insertedIds) {
        await pgDb.delete(scrapeRuns).where(eq(scrapeRuns.id, id));
      }
      await dbHandle.close();
    }
  });
});
