import { expect, test } from "@playwright/test";
import { attachErrorListeners } from "./helpers/calm-layout";

test.describe("M3 Compatibility scenario: Missing/unverified clearances", () => {
  test("case with null clearances surfaces Unverified badge and unverified F03 issue, never silent pass", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.goto("/build", { waitUntil: "networkidle" });

    // Select Ant Esports ICE-100 TG (unverified clearances)
    await page.getByTestId("choose-case").click();
    const row = page.getByTestId("picker-row-case-ant-esports-ice-100-tg");
    await expect(row).toBeVisible();
    await expect(row).toContainText("Unverified");
    await page.getByTestId("select-part-case-ant-esports-ice-100-tg").click();
    await page.waitForURL(/\/build$/);

    // Select a PSU to trigger F03 unverified check
    await page.getByTestId("choose-psu").click();
    await page.getByTestId("select-part-psu-deepcool-pn750m").click();
    await page.waitForURL(/\/build$/);

    await expect(
      page.getByTestId("build-row").filter({ hasText: "Ant Esports ICE-100 Air Mini" }),
    ).toContainText("Unverified specs");
    await expect(page.getByTestId("summary-compat-pill")).toContainText("unverified");

    const f03 = page.getByTestId("compat-issue-F03");
    await expect(f03).toBeVisible();
    await expect(f03).toHaveAttribute("data-severity", "unverified");
    await expect(f03).not.toContainText("Compatible");
    errors.assertClean();
  });
});
