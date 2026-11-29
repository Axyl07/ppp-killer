import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BlockedError,
  mdcomputersAdapter,
  PoliteHttp,
  parseMdcomputersPage,
  parsePrimeabgbPage,
  parseVedantPage,
  primeabgbAdapter,
  REPO_ROOT,
  RobotsDisallowedError,
  vedantAdapter,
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
