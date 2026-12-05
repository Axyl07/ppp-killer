import { expect, test } from "@playwright/test";
import { createDb, type PgDb, sharedBuilds } from "@rig/db";
import { type BuildV1, computeBuildSlug } from "@rig/schema";
import { eq } from "drizzle-orm";
import {
  assertAccessible,
  assertCalmLayout,
  attachErrorListeners,
  installFrozenClock,
} from "./helpers/calm-layout";

const SAMPLE_BUILD: BuildV1 = {
  v: 1,
  name: "E2E Share Test Rig",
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

test.describe("M6 Share API, /b/[slug] view, exports & 1200x630 PNG card", () => {
  test("POST /api/share validation & idempotency, fresh context /b/[slug], exports, 404, and card.png IHDR 1200x630", async ({
    page,
    browser,
    request,
  }) => {
    const dbHandle = createDb();
    const pgDb = dbHandle.db as PgDb;
    const expectedSlug = computeBuildSlug(SAMPLE_BUILD);

    try {
      // 1) Payload validation guards
      const emptyRes = await request.post("/api/share", {
        data: { v: 1, items: { memory: [], storage: [], monitor: [] } },
      });
      expect(emptyRes.status()).toBe(400);

      const unknownIdRes = await request.post("/api/share", {
        data: {
          v: 1,
          items: { cpu: "cpu-does-not-exist", memory: [], storage: [], monitor: [] },
        },
      });
      expect(unknownIdRes.status()).toBe(400);

      const oversizeRes = await request.post("/api/share", {
        data: { v: 1, name: "x".repeat(5000), items: { memory: [], storage: [], monitor: [] } },
      });
      expect(oversizeRes.status()).toBe(413);

      // 2) Create shared build & verify idempotency
      const create1 = await request.post("/api/share", { data: SAMPLE_BUILD });
      expect(create1.status()).toBe(200);
      const body1 = (await create1.json()) as { slug: string; url: string };
      expect(body1.slug).toBe(expectedSlug);
      expect(body1.url).toBe(`/b/${expectedSlug}`);

      const create2 = await request.post("/api/share", { data: SAMPLE_BUILD });
      expect(create2.status()).toBe(200);
      expect(await create2.json()).toEqual(body1);

      // 3) GET /api/share/[slug] returns identical build
      const getApi = await request.get(`/api/share/${expectedSlug}`);
      expect(getApi.status()).toBe(200);
      const getBody = (await getApi.json()) as { slug: string; build: BuildV1 };
      expect(getBody.slug).toBe(expectedSlug);
      expect(getBody.build.items.cpu).toBe("cpu-amd-r5-7600");

      // 4) Verify /b/[slug]/card.png returns valid 1200x630 PNG > 10 KB + download header
      const cardRes = await request.get(`/b/${expectedSlug}/card.png`);
      expect(cardRes.status()).toBe(200);
      expect(cardRes.headers()["content-type"]).toContain("image/png");
      const cacheControl = cardRes.headers()["cache-control"] ?? "";
      if (cardRes.headers()["x-vercel-cache"]) {
        expect(cacheControl).toContain("public");
        expect(
          cacheControl.includes("max-age=3600") || cacheControl.includes("s-maxage=86400"),
        ).toBe(true);
      } else {
        expect(cacheControl).toContain("s-maxage=86400");
      }
      const pngBuf = await cardRes.body();
      expect(pngBuf.length).toBeGreaterThan(10 * 1024);
      // PNG magic header + IHDR dimensions at bytes 16..23
      expect(pngBuf.subarray(0, 8)).toEqual(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
      expect(pngBuf.readUInt32BE(16)).toBe(1200);
      expect(pngBuf.readUInt32BE(20)).toBe(630);

      const dlRes = await request.get(`/b/${expectedSlug}/card.png?download=1`);
      expect(dlRes.status()).toBe(200);
      expect(dlRes.headers()["content-disposition"]).toContain(`rigcraft-${expectedSlug}.png`);

      // 5) Open /b/[slug] in a fresh browser context, verify items, exports, calm-layout, axe, and "Edit a copy"
      const freshCtx = await browser.newContext();
      const freshPage = await freshCtx.newPage();
      await installFrozenClock(freshPage);
      const freshErrors = attachErrorListeners(freshPage);

      await freshPage.goto(`/b/${expectedSlug}`, { waitUntil: "domcontentloaded" });
      await expect(freshPage.locator("h1")).toHaveText("E2E Share Test Rig");
      await expect(freshPage.getByTestId("shared-row-cpu")).toContainText("Ryzen 5 7600");
      await expect(freshPage.getByTestId("shared-row-gpu")).toContainText("RTX 5070");
      await expect(freshPage.getByTestId("shared-total-price")).toBeVisible();

      const mdAttr = await freshPage
        .getByTestId("copy-reddit-md-btn")
        .getAttribute("data-export-markdown");
      expect(mdAttr).toContain("| Component | Selection | Store | Price |");
      expect(mdAttr).toContain("₹");
      expect(mdAttr).toContain(`/b/${expectedSlug}`);

      const txtAttr = await freshPage
        .getByTestId("copy-plain-text-btn")
        .getAttribute("data-export-text");
      expect(txtAttr).toContain("E2E Share Test Rig — RigCraft IN");
      expect(txtAttr).toContain("₹");

      await assertCalmLayout(freshPage);
      await assertAccessible(freshPage);

      // Click "Edit a copy" -> loads build into /build
      await freshPage.getByTestId("edit-copy-btn").click();
      await freshPage.waitForURL(/\/build$/);
      await expect(freshPage.getByTestId("core-count-pill")).toHaveText("8 / 8 core selected");
      freshErrors.assertClean();
      await freshCtx.close();

      // 6) Unknown slug -> 404 page renders cleanly with calm-layout + axe
      const notFoundRes = await page.goto("/b/nonexistent1", { waitUntil: "domcontentloaded" });
      expect(notFoundRes?.status()).toBe(404);
      await expect(page.locator("h1")).toContainText("couldn't find that build");
      await assertCalmLayout(page);
      await assertAccessible(page);
    } finally {
      await pgDb.delete(sharedBuilds).where(eq(sharedBuilds.slug, expectedSlug));
      await dbHandle.close();
    }
  });
});
