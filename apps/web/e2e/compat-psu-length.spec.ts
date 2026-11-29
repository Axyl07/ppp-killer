import { expect, test } from "@playwright/test";
import { attachErrorListeners } from "./helpers/calm-layout";

test.describe("M3 Compatibility scenario: Case max PSU length (F03)", () => {
  test("160 mm PSU case + 180 mm PSU flags F03 error and 1-click fix resolves it", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.goto("/build", { waitUntil: "networkidle" });

    // Select 160 mm max PSU case (Antec NX292)
    await page.getByTestId("choose-case").click();
    await page.getByTestId("select-part-case-antec-nx292").click();
    await page.waitForURL(/\/build$/);

    // Go to PSU picker; toggle compatible-only off to force-pick 180 mm PSU
    await page.getByTestId("choose-psu").click();
    await expect(page.getByTestId("compat-only-toggle")).toBeChecked();
    await expect(page.getByTestId("picker-row-psu-corsair-hx1000i-atx31")).toHaveCount(0);

    await page.getByTestId("compat-only-toggle").uncheck();
    await expect(page.getByTestId("picker-row-psu-corsair-hx1000i-atx31")).toBeVisible();
    await page.getByTestId("select-part-psu-corsair-hx1000i-atx31").click();
    await page.waitForURL(/\/build$/);

    // Verify F03 error with exact clearance numbers
    const f03 = page.getByTestId("compat-issue-F03");
    await expect(f03).toBeVisible();
    await expect(f03).toHaveAttribute("data-severity", "error");
    await expect(f03).toContainText("Max PSU length 160 mm · selected 180 mm");
    await expect(page.getByTestId("summary-compat-pill")).toHaveText("1 error");

    // Click 1-click Fix link
    await page.getByTestId("fix-F03-psu").click();
    await page.waitForURL(/\/parts\/psu\?pick=1&c=/);

    await expect(page.getByTestId("constraint-chip")).toContainText("length_mm <= 160");
    await expect(page.getByTestId("compat-only-toggle")).toBeChecked();
    await expect(page.getByTestId("picker-row-psu-corsair-hx1000i-atx31")).toHaveCount(0);

    // Pick 140 mm compatible PSU
    await page.getByTestId("select-part-psu-deepcool-pn750m").click();
    await page.waitForURL(/\/build$/);

    await expect(page.getByTestId("compat-issue-F03")).toHaveCount(0);
    await expect(page.getByTestId("summary-compat-pill")).toHaveText("Compatible");
    errors.assertClean();
  });
});
