import { expect, test } from "@playwright/test";
import { assertAccessible, assertCalmLayout, attachErrorListeners } from "./helpers/calm-layout";

function parseInr(text: string | null): number {
  return Number((text ?? "").replace(/[^0-9]/g, ""));
}

test.describe("M7 Recommender & Featured India Builds", () => {
  test("wizard solves under budget, opens in builder with 0 errors, and handles 4K @ ₹45k infeasible", async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/recommend", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("recommend-result")).toBeVisible();
    await assertCalmLayout(page);
    await assertAccessible(page);

    // 1. Test 4K at ₹45k -> infeasible with minimum budget > ₹45,000
    await page.getByTestId("budget-preset-45000").click();
    await page.getByTestId("workload-gaming_4k").click();
    await expect(page.getByTestId("recommend-infeasible")).toBeVisible();
    const minBudgetText = await page.getByTestId("infeasible-min-budget").textContent();
    expect(parseInr(minBudgetText)).toBeGreaterThan(45_000);

    // 2. Select ₹1.2L 1440p Gaming -> valid result under budget -> Open in builder -> 0 errors
    await page.getByTestId("budget-preset-120000").click();
    await page.getByTestId("workload-gaming_1440p").click();
    await expect(page.getByTestId("recommend-result")).toBeVisible();

    const totalText = await page.getByTestId("recommend-total").textContent();
    const solvedTotal = parseInr(totalText);
    expect(solvedTotal).toBeGreaterThan(50_000);
    expect(solvedTotal).toBeLessThanOrEqual(120_000);

    await page.getByTestId("recommend-open-builder-btn").click();
    await page.waitForURL("**/build");
    await expect(page.getByTestId("summary-total-price")).not.toHaveText("₹0");
    await expect(page.getByTestId("summary-compat-pill")).not.toContainText(/error/i);
    const builderTotalText = await page.getByTestId("summary-total-price").textContent();
    expect(parseInr(builderTotalText)).toBeLessThanOrEqual(120_000);
    expect(parseInr(builderTotalText)).toBeGreaterThan(50_000);

    errors.assertClean();
  });

  test("/builds lists all 8 curated builds and /builds/[id] opens cleanly with calm-layout & axe", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const errors = attachErrorListeners(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/builds", { waitUntil: "domcontentloaded" });

    await expect(page.locator('[data-testid^="featured-card-"]')).toHaveCount(8);
    await assertCalmLayout(page);
    await assertAccessible(page);

    await page.getByTestId("featured-inspect-gaming-120k").click();
    await page.waitForURL("**/builds/gaming-120k");
    await expect(page.getByTestId("featured-detail-total")).toBeVisible();
    await assertCalmLayout(page);
    await assertAccessible(page);

    // Also verify light theme & mobile calm-layout + axe on /recommend and /builds
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId("theme-toggle").click();
    await page.goto("/recommend", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("recommend-result")).toBeVisible();
    await assertCalmLayout(page);
    await assertAccessible(page);

    await page.goto("/builds", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid^="featured-card-"]')).toHaveCount(8);
    await assertCalmLayout(page);
    await assertAccessible(page);

    errors.assertClean();
  });
});
