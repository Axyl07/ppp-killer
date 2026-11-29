import { expect, test } from "@playwright/test";
import { createDb, listings, type PgDb } from "@rig/db";
import { eq } from "drizzle-orm";
import {
  assertAccessible,
  assertCalmLayout,
  attachErrorListeners,
  installFrozenClock,
} from "./helpers/calm-layout";

const TEST_PART_ID = "gpu-msi-rtx-5070-ventus-2x-oc-12g";

test.describe("M5 Part Detail page: offers freshness, SVG step chart, specs & methodology", () => {
  test("renders spec confidence, changes chart point count across 30d/90d/All, mutes stale (>36h) and hides (>96h) offers", async ({
    page,
    request,
  }) => {
    const dbHandle = createDb();
    const pgDb = dbHandle.db as PgDb;
    const insertedListingIds: number[] = [];
    const secret = process.env.REVALIDATE_SECRET ?? "ci-revalidate-secret";
    const revalidatePart = async () => {
      await request.post("/api/revalidate", {
        headers: { authorization: `Bearer ${secret}` },
        data: { tags: ["prices", `part:${TEST_PART_ID}`] },
      });
    };

    try {
      // Insert temporary stale (50h old) and hidden (120h old) offers against APP_NOW=2026-11-01T12:00:00+05:30
      const appNow = new Date("2026-11-01T12:00:00+05:30");
      const staleSeen = new Date(appNow.getTime() - 50 * 3_600_000);
      const hiddenSeen = new Date(appNow.getTime() - 120 * 3_600_000);

      const inserted = await pgDb
        .insert(listings)
        .values([
          {
            retailerId: "elitehubs",
            retailerSku: "E2E-STALE-5070",
            url: "https://elitehubs.com/e2e-stale-5070",
            titleRaw: "MSI RTX 5070 Ventus 2X OC 12GB (Stale)",
            partId: TEST_PART_ID,
            matchMethod: "override",
            matchStatus: "confirmed",
            matchScore: 1,
            priceInr: 49999,
            mrpInr: 55000,
            stock: "in_stock",
            source: "scrape",
            firstSeenAt: staleSeen,
            lastSeenAt: staleSeen,
            missCount: 0,
            isActive: true,
          },
          {
            retailerId: "vishalperipherals",
            retailerSku: "E2E-HIDDEN-5070",
            url: "https://vishalperipherals.com/e2e-hidden-5070",
            titleRaw: "MSI RTX 5070 Ventus 2X OC 12GB (Hidden)",
            partId: TEST_PART_ID,
            matchMethod: "override",
            matchStatus: "confirmed",
            matchScore: 1,
            priceInr: 48999,
            mrpInr: 55000,
            stock: "in_stock",
            source: "scrape",
            firstSeenAt: hiddenSeen,
            lastSeenAt: hiddenSeen,
            missCount: 0,
            isActive: true,
          },
        ])
        .returning({ id: listings.id });
      for (const r of inserted) insertedListingIds.push(r.id);
      await revalidatePart();

      await installFrozenClock(page);
      const errors = attachErrorListeners(page);

      await page.goto(`/parts/gpu/${TEST_PART_ID}`, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("spec-confidence-badge")).toContainText("Manufacturer sourced");
      await expect(page.getByTestId("part-best-price")).toBeVisible();
      // Specs formatted cleanly for humans — zero raw JSON strings
      await expect(page.locator("body")).toContainText("1× 12V-2x6");
      await expect(page.locator("body")).toContainText("1× HDMI, 3× DP");
      await expect(page.locator("body")).not.toContainText('{"type"');
      await expect(page.locator("body")).not.toContainText('{"hdmi"');

      // Stale offer (50h) is rendered muted with data-freshness="stale"
      const staleRow = page.getByTestId("offer-row-elitehubs");
      await expect(staleRow).toBeVisible();
      await expect(staleRow).toHaveAttribute("data-freshness", "stale");
      await expect(staleRow).toContainText("Stale");

      // Hidden offer (120h) is completely absent
      await expect(page.getByTestId("offer-row-vishalperipherals")).toHaveCount(0);

      // Step chart range switching changes point count monotonically: 30d < 90d < all
      const pathEl = page.getByTestId("chart-step-path");
      await expect(pathEl).toBeVisible();
      const pts90 = Number(await pathEl.getAttribute("data-points"));
      expect(pts90).toBeGreaterThanOrEqual(80);

      await page.getByTestId("range-30d").click();
      await expect
        .poll(async () => Number(await pathEl.getAttribute("data-points")))
        .toBeLessThan(pts90);
      const pts30 = Number(await pathEl.getAttribute("data-points"));
      expect(pts30).toBeGreaterThanOrEqual(25);

      await page.getByTestId("range-all").click();
      await expect
        .poll(async () => Number(await pathEl.getAttribute("data-points")))
        .toBeGreaterThan(pts90);

      await assertCalmLayout(page);
      await assertAccessible(page);
      errors.assertClean();
    } finally {
      for (const id of insertedListingIds) {
        await pgDb.delete(listings).where(eq(listings.id, id));
      }
      await revalidatePart();
      await request.get(`/parts/gpu/${TEST_PART_ID}`);
      await dbHandle.close();
    }
  });

  test("/about/methodology renders cleanly with calm-layout and zero axe violations", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.goto("/about/methodology", { waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toContainText("Methodology");
    await assertCalmLayout(page);
    await assertAccessible(page);
    errors.assertClean();
  });
});
