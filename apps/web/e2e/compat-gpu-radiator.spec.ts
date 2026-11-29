import { expect, test } from "@playwright/test";
import { attachErrorListeners } from "./helpers/calm-layout";

test.describe("M3 Compatibility scenario: Front-mounted 360 mm radiator vs GPU length (G01)", () => {
  test("Corsair 4000D + 360 mm front AIO + 348 mm GPU flags G01 and 1-click fix resolves it", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.goto("/build", { waitUntil: "networkidle" });

    // 1) Select Corsair 4000D Airflow (front-only 360 mm rad, 305 mm GPU clearance with front rad)
    await page.getByTestId("choose-case").click();
    await page.getByTestId("select-part-case-corsair-4000d-airflow").click();
    await page.waitForURL(/\/build$/);

    // 2) Select Arctic Liquid Freezer III 360 AIO
    await page.getByTestId("choose-cpu_cooler").click();
    await page.getByTestId("select-part-cooler-arctic-lf3-360").click();
    await page.waitForURL(/\/build$/);

    // 3) Force-select 348 mm GPU (ASUS TUF RTX 5080) by toggling Compatible only off
    await page.getByTestId("choose-gpu").click();
    await expect(page.getByTestId("compat-only-toggle")).toBeChecked();
    await expect(page.getByTestId("picker-row-gpu-asus-tuf-rtx-5080-oc-16g")).toHaveCount(0);

    await page.getByTestId("compat-only-toggle").uncheck();
    await page.getByTestId("select-part-gpu-asus-tuf-rtx-5080-oc-16g").click();
    await page.waitForURL(/\/build$/);

    // Verify G01 error mentions front-mounted 360 mm radiator and 305 mm effective clearance
    const g01 = page.getByTestId("compat-issue-G01");
    await expect(g01).toBeVisible();
    await expect(g01).toHaveAttribute("data-severity", "error");
    await expect(g01).toContainText("348 mm");
    await expect(g01).toContainText("305 mm");
    await expect(g01).toContainText("front-mounted 360 mm radiator");
    await expect(page.getByTestId("build-summary")).toContainText("front mount");

    // Click 1-click GPU fix and select compact 236 mm RTX 5070
    await page.getByTestId("fix-G01-gpu").click();
    await page.waitForURL(/\/parts\/gpu\?pick=1&c=/);
    await expect(page.getByTestId("constraint-chip")).toContainText("length_mm <= 305");
    await expect(page.getByTestId("picker-row-gpu-asus-tuf-rtx-5080-oc-16g")).toHaveCount(0);

    await page.getByTestId("select-part-gpu-msi-rtx-5070-ventus-2x-oc-12g").click();
    await page.waitForURL(/\/build$/);

    await expect(page.getByTestId("compat-issue-G01")).toHaveCount(0);
    await expect(page.getByTestId("summary-compat-pill")).toHaveText("Compatible");
    errors.assertClean();
  });
});
