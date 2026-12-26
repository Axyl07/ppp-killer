import { expect, test } from "@playwright/test";
import { optimizeAllModes, type PricedOffer } from "@rig/pricing";
import { formatINR } from "@rig/schema";
import type { CatalogSnapshot } from "../lib/catalog-types";
import { assertAccessible, assertCalmLayout, attachErrorListeners } from "./helpers/calm-layout";

const BUILD_SLOTS = [
  ["cpu", "cpu-amd-r5-7600"],
  ["motherboard", "mobo-msi-pro-b650m-a-wifi"],
  ["gpu", "gpu-msi-rtx-5070-ventus-2x-oc-12g"],
  ["psu", "psu-deepcool-pn750m"],
] as const;

test.describe("M5 Builder cart optimizer (Split / Best 2 / Single)", () => {
  test("toggling optimizer modes matches exact @rig/pricing totals and updates store counts", async ({
    page,
    request,
  }) => {
    const errors = attachErrorListeners(page);
    const res = await request.get("/api/catalog");
    expect(res.status()).toBe(200);
    const catalog = (await res.json()) as CatalogSnapshot;

    const offersMap = new Map<string, readonly PricedOffer[]>();
    for (const part of catalog.parts) offersMap.set(part.id, part.offers);

    const expected = optimizeAllModes(
      BUILD_SLOTS.map(([, partId]) => ({ partId, qty: 1 })),
      offersMap,
      new Date(catalog.generatedAt),
    );

    await page.goto("/build", { waitUntil: "domcontentloaded" });
    for (const [slot, partId] of BUILD_SLOTS) {
      await page.getByTestId(`choose-${slot}`).click();
      await page.getByTestId(`select-part-${partId}`).click();
      await page.waitForURL(/\/build$/);
    }

    // Split mode (default)
    await expect(page.getByTestId("summary-total-price")).toHaveText(
      formatINR(expected.split.totalInr),
    );
    await expect(page.getByTestId("optimizer-stores-count")).toContainText(
      `${expected.split.storesUsed.length}`,
    );

    // Best 2 mode
    await page.getByTestId("opt-mode-best_two").click();
    await expect(page.getByTestId("summary-total-price")).toHaveText(
      formatINR(expected.best_two.totalInr),
    );
    await expect(page.getByTestId("optimizer-stores-count")).toContainText(
      `${expected.best_two.storesUsed.length}`,
    );

    // Single store mode
    await page.getByTestId("opt-mode-single_store").click();
    await expect(page.getByTestId("summary-total-price")).toHaveText(
      formatINR(expected.single_store.totalInr),
    );
    await expect(page.getByTestId("optimizer-stores-count")).toContainText(
      `${expected.single_store.storesUsed.length}`,
    );

    await assertCalmLayout(page);
    await assertAccessible(page);
    errors.assertClean();
  });

  test("uncovered item in single_store mode renders Unavailable without excluded-store price or buy link", async ({
    page,
    request,
  }) => {
    const errors = attachErrorListeners(page);
    const res = await request.get("/api/catalog");
    const catalog = (await res.json()) as CatalogSnapshot;
    const nowIso = catalog.generatedAt;

    // Craft deterministic disjoint store offers: CPU only on PrimeABGB (₹18,000), GPU only on MDComputers (₹50,000)
    const patched: CatalogSnapshot = {
      ...catalog,
      parts: catalog.parts.map((p) => {
        if (p.id === "cpu-amd-r5-7600") {
          const offer = {
            retailerId: "primeabgb",
            priceInr: 18000,
            mrpInr: null,
            stock: "in_stock" as const,
            seenAt: nowIso,
            url: "https://www.primeabgb.com/cpu-7600",
            source: "scrape" as const,
          };
          return { ...p, best: offer, offers: [offer] };
        }
        if (p.id === "gpu-msi-rtx-5070-ventus-2x-oc-12g") {
          const offer = {
            retailerId: "mdcomputers",
            priceInr: 50000,
            mrpInr: null,
            stock: "in_stock" as const,
            seenAt: nowIso,
            url: "https://mdcomputers.in/gpu-5070",
            source: "scrape" as const,
          };
          return { ...p, best: offer, offers: [offer] };
        }
        return p;
      }),
    };

    await page.route("**/api/catalog*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(patched),
      });
    });

    await page.route("**/api/parts*", async (route) => {
      const url = new URL(route.request().url());
      const cat = url.searchParams.get("category");
      const filtered = cat ? patched.parts.filter((p) => p.category === cat) : patched.parts;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ...patched, parts: filtered }),
      });
    });

    await page.goto("/build", { waitUntil: "domcontentloaded" });
    await page.getByTestId("choose-cpu").click();
    await page.getByTestId("select-part-cpu-amd-r5-7600").click();
    await page.waitForURL(/\/build$/);

    await page.getByTestId("choose-gpu").click();
    await page.getByTestId("select-part-gpu-msi-rtx-5070-ventus-2x-oc-12g").click();
    await page.waitForURL(/\/build$/);

    // Split mode covers both items: ₹18,000 + ₹50,000 = ₹68,000 across 2 stores
    await expect(page.getByTestId("summary-total-price")).toHaveText(formatINR(68000));

    // Switch to single_store: tie on coveredCount=1, lower total wins -> PrimeABGB (₹18,000), GPU is uncovered!
    await page.getByTestId("opt-mode-single_store").click();
    await expect(page.getByTestId("summary-total-price")).toHaveText(formatINR(18000));
    await expect(page.getByTestId("optimizer-uncovered")).toContainText("1 item(s) unavailable");
    await expect(page.getByTestId("row-price-unavailable-gpu")).toHaveText("—");
    const gpuRow = page.locator('[data-slot="gpu"]');
    await expect(gpuRow).toContainText("Unavailable");
    await expect(gpuRow.locator('a[href*="mdcomputers.in"]')).toHaveCount(0);

    await assertCalmLayout(page);
    await assertAccessible(page);
    errors.assertClean();
  });
});
