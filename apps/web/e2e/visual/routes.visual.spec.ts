import { expect, test } from "@playwright/test";
import { createDb, type PgDb, sharedBuilds } from "@rig/db";
import { type BuildV1, computeBuildSlug } from "@rig/schema";
import { eq } from "drizzle-orm";
import { attachErrorListeners, installFrozenClock } from "../helpers/calm-layout";

const VISUAL_SAMPLE_BUILD: BuildV1 = {
  v: 1,
  name: "1440p Indian Gaming Reference",
  items: {
    cpu: "cpu-amd-r5-7600",
    cpu_cooler: "cooler-deepcool-ak400",
    motherboard: "mobo-msi-pro-b650m-a-wifi",
    memory: [{ id: "ram-gskill-flare-32g-2x16-ddr5-6000-cl30", qty: 1 }],
    storage: [{ id: "ssd-wd-sn580-1tb", qty: 1 }],
    gpu: "gpu-msi-rtx-5070-ventus-2x-oc-12g",
    case: "case-lianli-lancool-216",
    psu: "psu-deepcool-pn750m",
    monitor: [],
  },
};

const VISUAL_SAMPLE_SLUG = computeBuildSlug(VISUAL_SAMPLE_BUILD);

const ROUTES = [
  { path: "/", name: "home" },
  { path: "/build", name: "build" },
  { path: "/parts/gpu", name: "parts-gpu" },
  { path: "/parts/gpu/gpu-msi-rtx-5070-ventus-2x-oc-12g", name: "part-detail" },
  { path: "/about/methodology", name: "methodology" },
  { path: `/b/${VISUAL_SAMPLE_SLUG}`, name: "shared-build" },
  { path: "/b/nonexistent1", name: "share-404", allow404: true },
  { path: "/recommend", name: "recommend" },
  { path: "/builds", name: "builds" },
  { path: "/builds/gaming-120k", name: "build-detail" },
  { path: "/status", name: "status" },
] as const;

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;

const THEMES = ["dark", "light"] as const;

test.describe("@visual M0–M9 v1.0.0 route baselines", () => {
  test.beforeAll(async () => {
    const dbHandle = createDb();
    const pgDb = dbHandle.db as PgDb;
    try {
      await pgDb
        .insert(sharedBuilds)
        .values({ slug: VISUAL_SAMPLE_SLUG, build: VISUAL_SAMPLE_BUILD })
        .onConflictDoNothing({ target: sharedBuilds.slug });
    } finally {
      await dbHandle.close();
    }
  });

  test.afterAll(async () => {
    const dbHandle = createDb();
    const pgDb = dbHandle.db as PgDb;
    try {
      await pgDb.delete(sharedBuilds).where(eq(sharedBuilds.slug, VISUAL_SAMPLE_SLUG));
    } finally {
      await dbHandle.close();
    }
  });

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
          if (!("allow404" in route && route.allow404)) {
            errors.assertClean();
          }
        });
      }
    }
  }
});
