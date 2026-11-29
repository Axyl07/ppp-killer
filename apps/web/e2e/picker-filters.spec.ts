import { gzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import {
  assertAccessible,
  assertCalmLayout,
  attachErrorListeners,
  installFrozenClock,
} from "./helpers/calm-layout";

test.describe("M3 Catalog API budget & part picker filtering", () => {
  test("GET /api/catalog sets edge Cache-Control and stays under 250 KB gzipped", async ({
    request,
  }) => {
    const res = await request.get("/api/catalog");
    expect(res.status()).toBe(200);
    const cacheControl = res.headers()["cache-control"] ?? "";
    expect(cacheControl).toContain("s-maxage=3600");

    const raw = await res.body();
    const gzBytes = gzipSync(raw).length;
    expect(gzBytes).toBeLessThanOrEqual(250 * 1024);

    const json = JSON.parse(raw.toString("utf8")) as { parts: unknown[]; demo: boolean };
    expect(json.parts.length).toBe(150);
  });

  test("GPU picker filters by search, brand, min VRAM facet, and max price cleanly", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.goto("/parts/gpu", { waitUntil: "networkidle" });

    const allRows = page.locator('[data-testid^="picker-row-"]');
    const initialCount = await allRows.count();
    expect(initialCount).toBe(22);

    // Min VRAM >= 16 GB
    await page.getByTestId("picker-category-facet").selectOption("16");
    const vram16Count = await allRows.count();
    expect(vram16Count).toBeGreaterThan(0);
    expect(vram16Count).toBeLessThan(initialCount);

    // Search narrows further
    await page.getByTestId("picker-search").fill("RTX 5080");
    await expect(allRows.first()).toContainText("5080");
    const searchCount = await allRows.count();
    expect(searchCount).toBeLessThanOrEqual(vram16Count);

    // Clear search and test max price filter
    await page.getByTestId("picker-search").fill("");
    await page.getByTestId("picker-category-facet").selectOption("");
    await page.getByTestId("picker-max-price").fill("35000");
    const budgetCount = await allRows.count();
    expect(budgetCount).toBeGreaterThan(0);
    expect(budgetCount).toBeLessThan(initialCount);

    await assertCalmLayout(page);
    await assertAccessible(page);
    errors.assertClean();
  });

  test("Compatible-only toggle hides incompatible parts by default and reveals inline reasons when unchecked", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.goto("/build", { waitUntil: "networkidle" });

    await page.getByTestId("choose-case").click();
    await page.getByTestId("select-part-case-antec-nx292").click();
    await page.waitForURL(/\/build$/);

    await page.getByTestId("choose-psu").click();
    await expect(page.getByTestId("compat-only-toggle")).toBeChecked();
    await expect(page.getByTestId("picker-row-psu-corsair-hx1000i-atx31")).toHaveCount(0);

    await page.getByTestId("compat-only-toggle").uncheck();
    const badRow = page.getByTestId("picker-row-psu-corsair-hx1000i-atx31");
    await expect(badRow).toBeVisible();
    await expect(badRow).toHaveAttribute("data-verdict", "incompatible");
    await expect(page.getByTestId("incompat-reason-psu-corsair-hx1000i-atx31")).toContainText(
      "Max PSU length 160 mm",
    );

    errors.assertClean();
  });

  for (const cfg of [
    { name: "desktop dark", width: 1440, height: 900, theme: "dark" as const },
    { name: "mobile light", width: 390, height: 844, theme: "light" as const },
  ]) {
    test(`/parts/gpu passes calm-layout and axe on ${cfg.name}`, async ({ page }) => {
      await page.setViewportSize({ width: cfg.width, height: cfg.height });
      await installFrozenClock(page);
      await page.addInitScript((mode) => {
        localStorage.setItem("rig:theme", mode);
      }, cfg.theme);
      const errors = attachErrorListeners(page);

      await page.goto("/parts/gpu", { waitUntil: "domcontentloaded" });
      await expect(page.locator('[data-testid^="picker-row-"]').first()).toBeVisible();
      await assertCalmLayout(page);
      await assertAccessible(page);
      errors.assertClean();
    });
  }
});
