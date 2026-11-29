import { spawn } from "node:child_process";
import { expect, test } from "@playwright/test";
import { createDb, listings, type PgDb } from "@rig/db";
import { eq } from "drizzle-orm";
import type { CatalogSnapshot } from "../lib/catalog-types";

const TEST_PART_ID = "gpu-msi-rtx-5070-ventus-2x-oc-12g";

async function waitForHealth(baseUrl: string, timeoutMs = 25_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

test.describe("M5 /api/revalidate tagged cache invalidation & DEMO_MODE=0 live HTTP verification", () => {
  test("POST /api/revalidate rejects 401 on missing/bad token and genuinely invalidates tagged catalog cache on valid token", async ({
    request,
  }) => {
    const noAuth = await request.post("/api/revalidate", {
      data: { tags: ["catalog"] },
    });
    expect(noAuth.status()).toBe(401);

    const badAuth = await request.post("/api/revalidate", {
      headers: { authorization: "Bearer wrong-secret-value" },
      data: { tags: ["catalog"] },
    });
    expect(badAuth.status()).toBe(401);

    const secret = process.env.REVALIDATE_SECRET ?? "ci-revalidate-secret";
    const dbHandle = createDb();
    const pgDb = dbHandle.db as PgDb;
    let insertedId: number | null = null;

    try {
      // 1) Prime tagged cache for /api/catalog
      const beforeRes = await request.get("/api/catalog");
      expect(beforeRes.status()).toBe(200);
      const beforeSnap = (await beforeRes.json()) as CatalogSnapshot;
      const beforeBest = beforeSnap.parts.find((p) => p.id === TEST_PART_ID)?.best?.priceInr;
      expect(beforeBest).toBeGreaterThan(20_000);

      // 2) Mutate DB with an unmistakably cheaper live offer
      const now = new Date("2026-11-01T11:30:00+05:30");
      const inserted = await pgDb
        .insert(listings)
        .values({
          retailerId: "clarion",
          retailerSku: "E2E-REVAL-5070",
          url: "https://clarioncomputers.in/e2e-reval-5070",
          titleRaw: "MSI RTX 5070 Ventus 2X OC 12GB (Revalidate Probe)",
          partId: TEST_PART_ID,
          matchMethod: "override",
          matchStatus: "confirmed",
          matchScore: 1,
          priceInr: 12345,
          mrpInr: 55000,
          stock: "in_stock",
          source: "scrape",
          firstSeenAt: now,
          lastSeenAt: now,
          missCount: 0,
          isActive: true,
        })
        .returning({ id: listings.id });
      insertedId = inserted[0]?.id ?? null;

      // 3) Before revalidation, cached response STILL returns old price (proves tagged cache is live!)
      const cachedRes = await request.get("/api/catalog");
      const cachedSnap = (await cachedRes.json()) as CatalogSnapshot;
      expect(cachedSnap.parts.find((p) => p.id === TEST_PART_ID)?.best?.priceInr).toBe(beforeBest);

      // 4) Trigger POST /api/revalidate with valid Bearer token
      const revalRes = await request.post("/api/revalidate", {
        headers: { authorization: `Bearer ${secret}` },
        data: { tags: ["catalog", "prices"] },
      });
      expect(revalRes.status()).toBe(200);
      expect(await revalRes.json()).toEqual({ ok: true, revalidated: ["catalog", "prices"] });

      // 5) Next read immediately sees the new ₹12,345 DB offer!
      const freshRes = await request.get("/api/catalog");
      const freshSnap = (await freshRes.json()) as CatalogSnapshot;
      expect(freshSnap.parts.find((p) => p.id === TEST_PART_ID)?.best?.priceInr).toBe(12345);
    } finally {
      if (insertedId !== null) {
        await pgDb.delete(listings).where(eq(listings.id, insertedId));
        await request.post("/api/revalidate", {
          headers: { authorization: `Bearer ${secret}` },
          data: { tags: ["catalog", "prices", `part:${TEST_PART_ID}`] },
        });
        await request.get("/api/catalog");
      }
      await dbHandle.close();
    }
  });

  test("DEMO_MODE=0 live server hides demo-ribbon, excludes source='seed' everywhere, and renders Unavailable instead of ₹0", async () => {
    test.setTimeout(45_000);
    const port = 3199;
    const baseUrl = `http://127.0.0.1:${port}`;
    const child = spawn("pnpm", ["exec", "next", "start", "-H", "127.0.0.1", "-p", String(port)], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        TZ: "Asia/Kolkata",
        APP_NOW: "2026-11-01T12:00:00+05:30",
        DEMO_MODE: "0",
        DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://postgres@127.0.0.1:54329/rigcraft",
      },
      stdio: "ignore",
    });

    try {
      await waitForHealth(baseUrl);

      // 1) Home page hides demo-ribbon
      const homeHtml = await (await fetch(`${baseUrl}/`)).text();
      expect(homeHtml).not.toContain('data-testid="demo-ribbon"');

      // 2) /api/catalog excludes all source='seed' offers
      const catJson = (await (await fetch(`${baseUrl}/api/catalog`)).json()) as CatalogSnapshot;
      expect(catJson.demo).toBe(false);
      for (const p of catJson.parts) {
        expect(p.offers.some((o) => o.source === "seed")).toBe(false);
      }

      // 3) /api/parts/[id]/history excludes seed history
      const histJson = (await (
        await fetch(`${baseUrl}/api/parts/${TEST_PART_ID}/history?range=all`)
      ).json()) as { demo: boolean; days: unknown[]; perRetailer: unknown[] };
      expect(histJson.demo).toBe(false);
      expect(histJson.days).toHaveLength(0);
      expect(histJson.perRetailer).toHaveLength(0);

      // 4) Part detail page renders Unavailable (never ₹0) when no live offer exists
      const partHtml = await (await fetch(`${baseUrl}/parts/gpu/${TEST_PART_ID}`)).text();
      expect(partHtml).not.toContain('data-testid="demo-ribbon"');
      expect(partHtml).toContain("Unavailable");
      expect(partHtml).not.toContain('data-testid="part-best-price" data-price');
    } finally {
      child.kill("SIGTERM");
    }
  });
});
