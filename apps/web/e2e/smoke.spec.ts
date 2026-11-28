import { expect, test } from "@playwright/test";
import {
  assertAccessible,
  assertCalmLayout,
  attachErrorListeners,
  installFrozenClock,
} from "./helpers/calm-layout";

const ROUTES = ["/", "/build", "/status"] as const;
const THEMES = ["dark", "light"] as const;
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

const EXPECTED_RETAILERS = [
  "PrimeABGB",
  "MDComputers",
  "Vedant Computers",
  "EliteHubs",
  "Vishal Peripherals",
  "Clarion Computers",
] as const;

test.describe("M0 smoke, calm-layout & accessibility", () => {
  test("GET /api/health reports database up", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { ok: boolean; db: string; catalogGeneratedAt: string };
    expect(body.ok).toBe(true);
    expect(body.db).toBe("up");
    expect(body.catalogGeneratedAt).toBeTruthy();
  });

  for (const vp of VIEWPORTS) {
    for (const theme of THEMES) {
      for (const route of ROUTES) {
        test(`${route} renders cleanly at ${vp.name} (${vp.width}x${vp.height}) in ${theme}`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await installFrozenClock(page);
          await page.addInitScript((mode) => {
            localStorage.setItem("rig:theme", mode);
          }, theme);
          const errors = attachErrorListeners(page);

          await page.goto(route, { waitUntil: "networkidle" });
          await expect(page.locator("h1")).toBeVisible();

          const isDark = await page.evaluate(() =>
            document.documentElement.classList.contains("dark"),
          );
          expect(isDark).toBe(theme === "dark");

          if (route === "/build") {
            await expect(page.getByTestId("build-row")).toHaveCount(10);
            const detailsOpen = await page
              .getByTestId("secondary-slots")
              .evaluate((el) => (el as HTMLDetailsElement).open);
            expect(detailsOpen).toBe(false);
          }

          if (route === "/status") {
            await expect(page.getByText("source: db")).toBeVisible();
            for (const retailer of EXPECTED_RETAILERS) {
              await expect(page.getByText(retailer)).toBeVisible();
            }
          }

          await assertCalmLayout(page);
          await assertAccessible(page);
          errors.assertClean();
        });
      }
    }
  }
});
