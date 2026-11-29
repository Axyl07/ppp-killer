import { expect, test } from "@playwright/test";
import {
  assertAccessible,
  assertCalmLayout,
  attachErrorListeners,
  installFrozenClock,
} from "./helpers/calm-layout";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

test.describe("Theme: dark default, no flash, light toggle persistence", () => {
  for (const vp of VIEWPORTS) {
    test(`starts in dark mode at domcontentloaded, toggles to light, persists across reload (${vp.name})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await installFrozenClock(page);
      const errors = attachErrorListeners(page);

      await page.goto("/build", { waitUntil: "domcontentloaded" });
      const initiallyDark = await page.evaluate(() =>
        document.documentElement.classList.contains("dark"),
      );
      expect(initiallyDark).toBe(true);

      await page.waitForLoadState("load");
      await expect(page.getByTestId("build-summary")).toBeVisible();
      await assertCalmLayout(page);
      await assertAccessible(page);

      await page.getByTestId("theme-toggle").click();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")))
        .toBe(false);

      await assertCalmLayout(page);
      await assertAccessible(page);

      await page.reload({ waitUntil: "domcontentloaded" });
      const staysLightAtLoad = await page.evaluate(() =>
        document.documentElement.classList.contains("dark"),
      );
      expect(staysLightAtLoad).toBe(false);

      await page.waitForLoadState("load");
      await expect(page.getByTestId("build-summary")).toBeVisible();
      await assertCalmLayout(page);
      await assertAccessible(page);
      errors.assertClean();
    });
  }
});
