import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BlockedError,
  createShopifyAdapter,
  elitehubsAdapter,
  mdcomputersAdapter,
  PoliteHttp,
  parseElitehubsPage,
  parseMdcomputersPage,
  parsePrimeabgbPage,
  parseVedantPage,
  parseVishalperipheralsPage,
  primeabgbAdapter,
  REPO_ROOT,
  RobotsDisallowedError,
  vedantAdapter,
  vishalperipheralsAdapter,
} from "../src/index.ts";

const FIXTURES_DIR = join(REPO_ROOT, "packages/scrapers/test/fixtures");

describe("@rig/scrapers parsers & PoliteHttp", () => {
  it("parses all 3 PrimeABGB Woo Store API fixtures with exact counts, stock, MRP and MPNs", async () => {
    const http = new PoliteHttp({ fixturesDir: FIXTURES_DIR, disableSleep: true });
    const parsed = [];
    for (const route of primeabgbAdapter.categories) {
      for await (const page of primeabgbAdapter.listPages(route, http)) {
        parsed.push(...primeabgbAdapter.parse(page));
      }
    }

    expect(parsed).toHaveLength(24);
    const ryzen7600 = parsed.find((p) => p.retailerSku === "100-100001015BOX");
    expect(ryzen7600).toMatchObject({
      priceInr: 18299,
      mrpInr: 22499,
      stock: "in_stock",
      mpn: "100-100001015BOX",
      categoryHint: "cpu",
    });

    const oos = parsed.find((p) => p.retailerSku === "100-100001084WOF");
    expect(oos?.stock).toBe("out_of_stock");

    const broken = parsePrimeabgbPage({
      url: "fixture://primeabgb/broken-layout.json",
      category: "cpu",
      pageNumber: 1,
      contentType: "json",
      body: readFileSync(join(FIXTURES_DIR, "primeabgb/broken-layout.json"), "utf8"),
      headers: {},
    });
    expect(broken).toHaveLength(0);
  });

  it("parses all 3 MDComputers OpenCart HTML + JSON-LD fixtures cleanly", async () => {
    const http = new PoliteHttp({ fixturesDir: FIXTURES_DIR, disableSleep: true });
    const parsed = [];
    for (const route of mdcomputersAdapter.categories) {
      for await (const page of mdcomputersAdapter.listPages(route, http)) {
        parsed.push(...mdcomputersAdapter.parse(page));
      }
    }

    expect(parsed).toHaveLength(23);
    const ryzen7600 = parsed.find((p) => p.retailerSku === "MDC-CPU-7600");
    expect(ryzen7600).toMatchObject({
      priceInr: 18499,
      mrpInr: 22999,
      stock: "in_stock",
      mpn: "100-100001015BOX",
      url: "https://mdcomputers.in/amd-ryzen-5-7600.html",
    });

    const oosCpu = parsed.find((p) => p.retailerSku === "MDC-CPU-9800X3D");
    expect(oosCpu?.stock).toBe("out_of_stock");

    const oosPsu = parsed.find((p) => p.retailerSku === "MDC-PSU-SF750");
    expect(oosPsu?.stock).toBe("out_of_stock");

    const broken = parseMdcomputersPage({
      url: "fixture://mdcomputers/broken-layout.html",
      category: "cpu",
      pageNumber: 1,
      contentType: "html",
      body: readFileSync(join(FIXTURES_DIR, "mdcomputers/broken-layout.html"), "utf8"),
      headers: {},
    });
    expect(broken).toHaveLength(0);
  });

  it("parses all 3 Vedant Computers OpenCart HTML + JSON-LD fixtures cleanly and avoids disallowed query params", async () => {
    const http = new PoliteHttp({ fixturesDir: FIXTURES_DIR, disableSleep: true });
    const parsed = [];
    for (const route of vedantAdapter.categories) {
      expect(route.url).not.toMatch(/\?(page|sort|order|limit|filter_)/);
      for await (const page of vedantAdapter.listPages(route, http)) {
        parsed.push(...vedantAdapter.parse(page));
      }
    }

    expect(parsed).toHaveLength(24);
    const ryzen7900 = parsed.find((p) => p.retailerSku === "VED-CPU-7900");
    expect(ryzen7900).toMatchObject({
      priceInr: 34499,
      mrpInr: 42999,
      stock: "in_stock",
      mpn: "100-100000590BOX",
      url: "https://www.vedantcomputers.com/amd-ryzen-9-7900-processor",
    });

    const rtx5080 = parsed.find((p) => p.retailerSku === "VED-GPU-5080-MSI");
    expect(rtx5080).toMatchObject({
      priceInr: 111999,
      mrpInr: 124999,
      stock: "in_stock",
      mpn: "G5080-16V3C",
    });

    const oosCpu = parsed.find((p) => p.retailerSku === "VED-CPU-9800X3D");
    expect(oosCpu?.stock).toBe("out_of_stock");

    const oosPsu = parsed.find((p) => p.retailerSku === "VED-PSU-HX1000I");
    expect(oosPsu?.stock).toBe("out_of_stock");

    const broken = parseVedantPage({
      url: "fixture://vedant/broken-layout.html",
      category: "cpu",
      pageNumber: 1,
      contentType: "html",
      body: readFileSync(join(FIXTURES_DIR, "vedant/broken-layout.html"), "utf8"),
      headers: {},
    });
    expect(broken).toHaveLength(0);
  });

  it("parses Vishal Peripherals Shopify /products.json fixture with 10-category inference, variant titles, MRP, stock, and peripheral filtering", async () => {
    const http = new PoliteHttp({ fixturesDir: FIXTURES_DIR, disableSleep: true });
    const parsed = [];
    for (const route of vishalperipheralsAdapter.categories) {
      for await (const page of vishalperipheralsAdapter.listPages(route, http)) {
        parsed.push(...vishalperipheralsAdapter.parse(page));
      }
    }

    // 25 products in fixture: 24 PC components (including 1 combo excluded later by matcher) + 1 gaming mouse skipped
    expect(parsed).toHaveLength(24);
    expect(parsed.some((p) => p.title.toLowerCase().includes("logitech g102"))).toBe(false);

    const ryzen7600 = parsed.find((p) => p.retailerSku === "441000101");
    expect(ryzen7600).toMatchObject({
      title: "AMD Ryzen 5 7600 Desktop Processor AM5",
      url: "https://vishalperipherals.com/products/amd-ryzen-5-7600-desktop-processor",
      mpn: "100-100001015BOX",
      priceInr: 18350,
      mrpInr: 22499,
      stock: "in_stock",
      categoryHint: "cpu",
    });
    expect(ryzen7600?.variantLabel).toBeUndefined();

    // Meaningful variant title ("Black") is combined into title + variantLabel
    const ripjaws = parsed.find((p) => p.retailerSku === "441001601");
    expect(ripjaws).toMatchObject({
      title: "G.Skill Ripjaws V 16GB (2x8GB) DDR4 3200MHz CL16 Desktop Memory (Black)",
      variantLabel: "Black",
      mpn: "F4-3200C16D-16GVKB",
      priceInr: 3299,
      mrpInr: 4299,
      categoryHint: "memory",
    });

    // Out-of-stock items preserved cleanly
    const oos9800x3d = parsed.find((p) => p.retailerSku === "441000401");
    expect(oos9800x3d?.stock).toBe("out_of_stock");
    const oos5080 = parsed.find((p) => p.retailerSku === "441001101");
    expect(oos5080?.stock).toBe("out_of_stock");

    // All 10 PartCategory values inferred accurately
    const categories = new Set(parsed.map((p) => p.categoryHint));
    expect(categories).toEqual(
      new Set([
        "cpu",
        "gpu",
        "psu",
        "motherboard",
        "memory",
        "storage",
        "cpu_cooler",
        "case",
        "monitor",
        "ups",
      ]),
    );

    const broken = parseVishalperipheralsPage({
      url: "fixture://vishalperipherals/broken-layout.json",
      category: "cpu",
      pageNumber: 1,
      contentType: "json",
      body: readFileSync(join(FIXTURES_DIR, "vishalperipherals/broken-layout.json"), "utf8"),
      headers: {},
    });
    expect(broken).toHaveLength(0);
  });

  it("parses EliteHubs Shopify /products.json fixture cleanly and handles pagination early-stop", async () => {
    const http = new PoliteHttp({ fixturesDir: FIXTURES_DIR, disableSleep: true });
    const parsed = [];
    for (const route of elitehubsAdapter.categories) {
      for await (const page of elitehubsAdapter.listPages(route, http)) {
        parsed.push(...elitehubsAdapter.parse(page));
      }
    }

    // 24 products in fixture: 23 PC components + 1 mechanical keyboard skipped
    expect(parsed).toHaveLength(23);
    expect(parsed.some((p) => p.title.toLowerCase().includes("keychron"))).toBe(false);

    const ryzen7600 = parsed.find((p) => p.retailerSku === "552000101");
    expect(ryzen7600).toMatchObject({
      url: "https://elitehubs.com/products/amd-ryzen-5-7600-processor",
      mpn: "100-100001015BOX",
      priceInr: 18199,
      mrpInr: 22499,
      stock: "in_stock",
      categoryHint: "cpu",
    });

    const corsairRam = parsed.find((p) => p.retailerSku === "552001601");
    expect(corsairRam).toMatchObject({
      title: "Corsair Vengeance LPX 16GB (2x8GB) DDR4 3200MHz CL16 RAM (Black)",
      variantLabel: "Black",
      categoryHint: "memory",
    });

    const oosSf750 = parsed.find((p) => p.retailerSku === "552001201");
    expect(oosSf750?.stock).toBe("out_of_stock");

    const categories = new Set(parsed.map((p) => p.categoryHint));
    expect(categories).toEqual(
      new Set([
        "cpu",
        "gpu",
        "psu",
        "motherboard",
        "memory",
        "storage",
        "cpu_cooler",
        "case",
        "monitor",
        "ups",
      ]),
    );

    const broken = parseElitehubsPage({
      url: "fixture://elitehubs/broken-layout.json",
      category: "cpu",
      pageNumber: 1,
      contentType: "json",
      body: readFileSync(join(FIXTURES_DIR, "elitehubs/broken-layout.json"), "utf8"),
      headers: {},
    });
    expect(broken).toHaveLength(0);

    // Live pagination stops early when products.length < pageLimit
    const fetchedUrls: string[] = [];
    const pagedAdapter = createShopifyAdapter({
      id: "elitehubs",
      name: "EliteHubs",
      baseUrl: "https://elitehubs.com",
      pageLimit: 2,
      maxPages: 5,
    });
    const makeResp = (status: number, body: string) =>
      ({
        ok: status >= 200 && status < 300,
        status,
        text: async () => body,
        headers: new Map<string, string>(),
      }) as unknown as Awaited<ReturnType<typeof import("undici").fetch>>;

    const mockHttp = new PoliteHttp({
      disableSleep: true,
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.endsWith("/robots.txt")) return makeResp(200, "User-agent: *\nAllow: /\n");
        fetchedUrls.push(u);
        if (u.includes("page=1")) {
          return makeResp(
            200,
            JSON.stringify({
              products: [
                {
                  id: 1,
                  title: "AMD Ryzen 5 7600",
                  handle: "r5-7600",
                  product_type: "Processor",
                  variants: [{ id: 11, title: "Default Title", price: "18000", available: true }],
                },
                {
                  id: 2,
                  title: "AMD Ryzen 5 5600",
                  handle: "r5-5600",
                  product_type: "Processor",
                  variants: [{ id: 22, title: "Default Title", price: "10000", available: true }],
                },
              ],
            }),
          );
        }
        return makeResp(
          200,
          JSON.stringify({
            products: [
              {
                id: 3,
                title: "AMD Ryzen 7 7800X3D",
                handle: "r7-7800x3d",
                product_type: "Processor",
                variants: [{ id: 33, title: "Default Title", price: "38000", available: true }],
              },
            ],
          }),
        );
      },
    });

    const pages = [];
    for (const route of pagedAdapter.categories) {
      for await (const page of pagedAdapter.listPages(route, mockHttp)) {
        pages.push(page);
      }
    }
    expect(pages).toHaveLength(2);
    expect(fetchedUrls).toEqual([
      "https://elitehubs.com/products.json?limit=2&page=1",
      "https://elitehubs.com/products.json?limit=2&page=2",
    ]);
  });

  it("PoliteHttp enforces robots.txt disallow, detects 403/CF challenges, and throws BlockedError on persistent 429", async () => {
    const makeResponse = (status: number, body: string, headers: Record<string, string> = {}) =>
      ({
        ok: status >= 200 && status < 300,
        status,
        text: async () => body,
        headers: new Map(Object.entries(headers)),
      }) as unknown as Awaited<ReturnType<typeof import("undici").fetch>>;

    // 1) robots.txt disallow
    const robotsHttp = new PoliteHttp({
      disableSleep: true,
      fetchImpl: async (url) => {
        if (String(url).endsWith("/robots.txt")) {
          return makeResponse(200, "User-agent: *\nDisallow: /private/\n");
        }
        return makeResponse(200, "ok");
      },
    });
    await expect(robotsHttp.get("https://store.example.in/private/items")).rejects.toBeInstanceOf(
      RobotsDisallowedError,
    );

    // 2) Cloudflare challenge interstitial -> BlockedError
    const cfHttp = new PoliteHttp({
      disableSleep: true,
      fetchImpl: async (url) => {
        if (String(url).endsWith("/robots.txt"))
          return makeResponse(200, "User-agent: *\nAllow: /\n");
        return makeResponse(
          200,
          "<html><title>Just a moment...</title><div class='cf-chl'></div></html>",
        );
      },
    });
    await expect(cfHttp.get("https://store.example.in/gpu")).rejects.toBeInstanceOf(BlockedError);

    // 3) Persistent 429 -> retries maxRetries then throws BlockedError
    let calls = 0;
    const rateLimitedHttp = new PoliteHttp({
      disableSleep: true,
      maxRetries: 2,
      fetchImpl: async (url) => {
        if (String(url).endsWith("/robots.txt"))
          return makeResponse(200, "User-agent: *\nAllow: /\n");
        calls += 1;
        return makeResponse(429, "rate limited", { "retry-after": "1" });
      },
    });
    await expect(rateLimitedHttp.get("https://store.example.in/cpu")).rejects.toBeInstanceOf(
      BlockedError,
    );
    expect(calls).toBe(3);
  });
});
