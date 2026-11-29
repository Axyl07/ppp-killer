import { expect, test } from "@playwright/test";
import { attachErrorListeners, installFrozenClock } from "../helpers/calm-layout";

const ROUTES = [
  { path: "/", name: "home" },
  { path: "/build", name: "build" },
  { path: "/parts/gpu", name: "parts-gpu" },
  { path: "/parts/gpu/gpu-msi-rtx-5070-ventus-2x-oc-12g", name: "part-detail" },
  { path: "/about/methodology", name: "methodology" },
  { path: "/status", name: "status" },
] as const;

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

const THEMES = ["dark", "light"] as const;

test.describe("@visual M0 route baselines", () => {
  for (const route of ROUTES) {
    for (const vp of VIEWPORTS) {
      for (const theme of THEMES) {
        test(`@visual ${route.name} ${vp.name} ${theme}`, async ({ page }) => {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await installFrozenClock(page);
          await page.addInitScript((mode) => {
            localStorage.setItem("rig:theme", mode);
          }, theme);
          const errors = attachErrorListeners(page);

          await page.goto(route.path, { waitUntil: "networkidle" });
          if (route.name === "parts-gpu") {
            await expect(page.locator('[data-testid^="picker-row-"]').first()).toBeVisible();
          }
          await page.evaluate(async () => {
            await document.fonts.ready;
          });

          await expect(page).toHaveScreenshot(`${route.name}-${vp.name}-${theme}.png`, {
            fullPage: true,
          });
          errors.assertClean();
        });
      }
    }
  }
});
