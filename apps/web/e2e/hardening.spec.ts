import { expect, test } from "@playwright/test";
import { assertAccessible, assertCalmLayout } from "./helpers/calm-layout";

test.describe("M9 Hardening: SEO sitemap, robots.txt, and global 404", () => {
  test("GET /sitemap.xml lists core routes, featured builds, and all 170 active parts", async ({
    request,
  }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain("<urlset");
    expect(body).toContain("/build</loc>");
    expect(body).toContain("/recommend</loc>");
    expect(body).toContain("/builds/gaming-120k</loc>");
    expect(body).toContain("/parts/gpu/gpu-msi-rtx-5070-ventus-2x-oc-12g</loc>");
    expect(body).toContain("/parts/gpu/gpu-msi-rtx-5080-ventus-3x-oc-16g</loc>");
    const partLocCount = (body.match(/\/parts\/[a-z_]+\/[a-z0-9-]+<\/loc>/g) ?? []).length;
    expect(partLocCount).toBe(170);
  });

  test("GET /robots.txt allows public routes, disallows /api/, and advertises sitemap", async ({
    request,
  }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain("Disallow: /api/");
    expect(body).toContain("sitemap.xml");
  });

  test("global 404 renders calm layout and passes axe in dark and light mode", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const res = await page.goto("/nonexistent-route-xyz", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: /doesn't exist/i })).toBeVisible();
    await assertCalmLayout(page);
    await assertAccessible(page);

    await page.getByTestId("theme-toggle").click();
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    await assertCalmLayout(page);
    await assertAccessible(page);
  });
});
