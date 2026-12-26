import { expect, test } from "@playwright/test";
import { formatINR } from "@rig/schema";
import type { CatalogSnapshot } from "../lib/catalog-types";
import { assertAccessible, assertCalmLayout, attachErrorListeners } from "./helpers/calm-layout";

const FULL_BUILD_IDS = {
  cpu: "cpu-amd-r5-7600",
  cpu_cooler: "cooler-deepcool-ak400",
  motherboard: "mobo-msi-pro-b650m-a-wifi",
  memory: "ram-gskill-flare-32g-2x16-ddr5-6000-cl30",
  storage: "ssd-wd-sn580-1tb",
  gpu: "gpu-msi-rtx-5070-ventus-2x-oc-12g",
  case: "case-lianli-lancool-216",
  psu: "psu-deepcool-pn750m",
  ups: "ups-apc-smc1500i",
  monitor: "mon-lg-27gr75q",
} as const;

test.describe("M3 Builder core flows, persistence, URL codec, and keyboard nav", () => {
  test("full Core 8 + UPS + Monitor build calculates exact INR total & wattage, persists reload, and round-trips ?l= link", async ({
    page,
    browser,
    request,
  }) => {
    test.setTimeout(60_000);
    const errors = attachErrorListeners(page);
    const catalogRes = await request.get("/api/catalog");
    expect(catalogRes.status()).toBe(200);
    const catalog = (await catalogRes.json()) as CatalogSnapshot;
    const priceById = new Map(catalog.parts.map((p) => [p.id, p.best?.priceInr ?? 0]));

    await page.goto("/build", { waitUntil: "networkidle" });

    const coreOrder = [
      ["cpu", FULL_BUILD_IDS.cpu],
      ["cpu_cooler", FULL_BUILD_IDS.cpu_cooler],
      ["motherboard", FULL_BUILD_IDS.motherboard],
      ["memory", FULL_BUILD_IDS.memory],
      ["storage", FULL_BUILD_IDS.storage],
      ["gpu", FULL_BUILD_IDS.gpu],
      ["case", FULL_BUILD_IDS.case],
      ["psu", FULL_BUILD_IDS.psu],
    ] as const;

    for (const [slot, partId] of coreOrder) {
      await page.getByTestId(`choose-${slot}`).click();
      await page.waitForURL(new RegExp(`/parts/${slot}\\?pick=1`));
      await page.getByTestId(`select-part-${partId}`).click();
      await page.waitForURL(/\/build$/);
    }

    await expect(page.getByTestId("core-count-pill")).toHaveText("8 / 8 core selected");

    // Open secondary drawer and add UPS + Monitor
    await page.getByTestId("secondary-slots").locator("summary").click();
    await page.getByTestId("choose-ups").click();
    await page.getByTestId(`select-part-${FULL_BUILD_IDS.ups}`).click();
    await page.waitForURL(/\/build$/);

    await page.getByTestId("choose-monitor").click();
    await page.getByTestId(`select-part-${FULL_BUILD_IDS.monitor}`).click();
    await page.waitForURL(/\/build$/);

    const expectedTotal = Object.values(FULL_BUILD_IDS).reduce(
      (sum, id) => sum + (priceById.get(id) ?? 0),
      0,
    );
    expect(expectedTotal).toBeGreaterThan(100_000);

    await expect(page.getByTestId("summary-total-price")).toHaveText(formatINR(expectedTotal));
    await expect(page.getByTestId("summary-compat-pill")).toHaveText("Compatible");
    await expect(page.getByTestId("summary-wattage")).toContainText("/ 750 W");
    await expect(page.getByTestId("summary-ups")).toContainText("W AC");

    // Reload and assert localStorage persistence
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("summary-total-price")).toHaveText(formatINR(expectedTotal));
    await expect(page.getByTestId("core-count-pill")).toHaveText("8 / 8 core selected");

    // Read encoded URL parameter and open in a fresh browser context
    const encoded = await page.getByTestId("copy-link-btn").getAttribute("data-encoded-link");
    expect(encoded).toBeTruthy();

    const freshContext = await browser.newContext();
    const freshPage = await freshContext.newPage();
    const freshErrors = attachErrorListeners(freshPage);
    await freshPage.goto(`/build?l=${encoded}`, { waitUntil: "domcontentloaded" });
    await expect(freshPage.getByTestId("summary-total-price")).toHaveText(formatINR(expectedTotal));
    await expect(freshPage.getByTestId("core-count-pill")).toHaveText("8 / 8 core selected");
    await expect(freshPage.getByTestId("summary-compat-pill")).toHaveText("Compatible");
    freshErrors.assertClean();
    await freshContext.close();

    // Remove GPU and verify total updates immediately
    await page.getByTestId("remove-gpu").click();
    const totalWithoutGpu = expectedTotal - (priceById.get(FULL_BUILD_IDS.gpu) ?? 0);
    await expect(page.getByTestId("summary-total-price")).toHaveText(formatINR(totalWithoutGpu));
    await expect(page.getByTestId("core-count-pill")).toHaveText("7 / 8 core selected");

    await assertCalmLayout(page);
    await assertAccessible(page);
    errors.assertClean();
  });

  test("?l= import warns on invalid part ID and prompts before overwriting non-empty build", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    // 1) Invalid shortId `zzz` on GPU alongside valid shortId `1` on CPU
    await page.goto("/build?l=1.c-1.g-zzz", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("builder-toast")).toContainText("Skipped 1 unknown part ID");
    await expect(page.getByTestId("core-count-pill")).toHaveText("1 / 8 core selected");

    // 2) Navigating to another ?l= while build is non-empty shows confirm banner
    await page.goto("/build?l=1.c-2", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("import-confirm-banner")).toBeVisible();

    // Cancel preserves current build
    await page.getByTestId("cancel-replace-build").click();
    await expect(page.getByTestId("import-confirm-banner")).toHaveCount(0);
    await expect(page.getByTestId("core-count-pill")).toHaveText("1 / 8 core selected");

    // Confirm replaces current build
    await page.goto("/build?l=1.c-2.p-1", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("import-confirm-banner")).toBeVisible();
    await page.getByTestId("confirm-replace-build").click();
    await expect(page.getByTestId("import-confirm-banner")).toHaveCount(0);
    await expect(page.getByTestId("core-count-pill")).toHaveText("1 / 8 core selected");

    errors.assertClean();
  });

  test("keyboard-only flow can add a conflicting part and resolve it via 1-click fix", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.goto("/build", { waitUntil: "networkidle" });

    // Focus and activate Choose Case via keyboard
    await page.getByTestId("choose-case").focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/parts\/case\?pick=1/);

    await page.getByTestId("select-part-case-antec-nx292").focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/build$/);

    // Pick 180 mm PSU by toggling Compatible only off using Space key
    await page.getByTestId("choose-psu").focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/parts\/psu\?pick=1/);

    await page.getByTestId("compat-only-toggle").focus();
    await page.keyboard.press("Space");
    await page.getByTestId("select-part-psu-corsair-hx1000i-atx31").focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/build$/);

    await expect(page.getByTestId("compat-issue-F03")).toBeVisible();

    // Activate 1-click fix via keyboard
    await page.getByTestId("fix-F03-psu").focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/parts\/psu\?pick=1&c=/);

    await page.getByTestId("select-part-psu-deepcool-pn750m").focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/build$/);

    await expect(page.getByTestId("compat-issue-F03")).toHaveCount(0);
    await expect(page.getByTestId("summary-compat-pill")).toHaveText("Compatible");
    errors.assertClean();
  });
});
