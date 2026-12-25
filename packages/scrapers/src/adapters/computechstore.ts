import * as cheerio from "cheerio";
import type { PoliteHttp } from "../polite-http.ts";
import type {
  RawListing,
  RawPage,
  StockStatus,
  StoreAdapter,
  StoreCategoryRoute,
} from "../types.ts";

const COMPUTECH_BASE_URL = "https://computechstore.in";

function extractInrPrices(text: string): number[] {
  const out: number[] = [];
  for (const match of text.matchAll(/(?:₹|Rs\.?\s*)(\d[\d,]*(?:\.\d+)?)/gi)) {
    const raw = match[1];
    if (!raw) continue;
    const val = Math.round(Number(raw.replace(/,/g, "")));
    if (Number.isFinite(val) && val >= 100 && val <= 2_000_000) {
      out.push(val);
    }
  }
  return out;
}

export function parseComputechPage(page: RawPage): RawListing[] {
  const $ = cheerio.load(page.body);
  const listings: RawListing[] = [];
  const seenUrls = new Set<string>();

  $("div.group").each((_, el) => {
    const card = $(el);
    const link = card.find('a[href*="/product/"]').first();
    const rawHref = link.attr("href") ?? "";
    if (!rawHref) return;

    let url: string;
    try {
      url = new URL(rawHref, COMPUTECH_BASE_URL).toString();
    } catch {
      return;
    }
    if (seenUrls.has(url)) return;

    // Title usually appears in heading / secondary product link / img alt
    const headingText = card.find("h2, h3, h4").first().text().replace(/\s+/g, " ").trim();
    const textLink = card
      .find('a[href*="/product/"]')
      .toArray()
      .map((a) => $(a).text().replace(/\s+/g, " ").trim())
      .find((t) => t.length >= 6 && !/^view product$/i.test(t));
    const imgAlt = card.find("img[alt]").first().attr("alt")?.replace(/\s+/g, " ").trim() ?? "";

    const title = headingText || textLink || imgAlt;
    if (!title || title.length < 3) return;
    seenUrls.add(url);

    const cardText = card.text().replace(/\s+/g, " ");
    const prices = extractInrPrices(cardText);
    let priceInr: number | undefined;
    let mrpInr: number | undefined;
    if (prices.length >= 2) {
      priceInr = Math.min(prices[0] as number, prices[1] as number);
      const hi = Math.max(prices[0] as number, prices[1] as number);
      if (hi > priceInr) mrpInr = hi;
    } else if (prices.length === 1) {
      priceInr = prices[0];
    }

    const lowerText = cardText.toLowerCase();
    let stock: StockStatus = "in_stock";
    if (lowerText.includes("out of stock") || lowerText.includes("sold out")) {
      stock = "out_of_stock";
    } else if (lowerText.includes("pre-order") || lowerText.includes("preorder")) {
      stock = "preorder";
    }

    const slug =
      new URL(url).pathname
        .replace(/^\/|\/$/g, "")
        .split("/")
        .pop() ?? "item";

    const rawImg = card.find("img").first().attr("src");
    let imageUrl: string | undefined;
    if (rawImg && !rawImg.startsWith("data:")) {
      try {
        const resolved = new URL(rawImg, COMPUTECH_BASE_URL).toString();
        if (/^https?:\/\//i.test(resolved) && resolved.length <= 600) imageUrl = resolved;
      } catch {
        // ignore bad image urls
      }
    }

    listings.push({
      retailerSku: slug.slice(0, 160),
      url,
      title: title.slice(0, 400),
      ...(priceInr !== undefined ? { priceInr } : {}),
      ...(mrpInr !== undefined ? { mrpInr } : {}),
      stock,
      ...(imageUrl ? { imageUrl } : {}),
      categoryHint: page.category,
    });
  });

  return listings;
}

/**
 * Computech Store robots.txt disallows /*?* query params, so we fetch only clean base category URLs.
 */
const COMPUTECH_CATEGORIES: StoreCategoryRoute[] = [
  { category: "cpu", url: `${COMPUTECH_BASE_URL}/product-category/processor/` },
  { category: "motherboard", url: `${COMPUTECH_BASE_URL}/product-category/motherboard/` },
  { category: "memory", url: `${COMPUTECH_BASE_URL}/product-category/memory-ram/` },
  { category: "storage", url: `${COMPUTECH_BASE_URL}/product-category/storage/ssd/` },
  { category: "gpu", url: `${COMPUTECH_BASE_URL}/product-category/graphics-card/` },
  { category: "case", url: `${COMPUTECH_BASE_URL}/product-category/cabinet-case/` },
  { category: "psu", url: `${COMPUTECH_BASE_URL}/product-category/power-supply/` },
  { category: "cpu_cooler", url: `${COMPUTECH_BASE_URL}/product-category/cooling-system/` },
];

export const computechstoreAdapter: StoreAdapter = {
  id: "computechstore",
  name: "Computech Store",
  baseUrl: COMPUTECH_BASE_URL,
  platform: "custom",
  parserVersion: "computech-v1",
  source: "html",
  minDelayMs: 3500,
  categories: COMPUTECH_CATEGORIES,

  async *listPages(route: StoreCategoryRoute, http: PoliteHttp): AsyncIterable<RawPage> {
    if (http.isFixtureMode()) {
      const files = route.fixtureFiles ?? [];
      for (let i = 0; i < files.length; i += 1) {
        const filename = files[i];
        if (!filename) continue;
        const res = http.readFixture("computechstore", filename);
        yield {
          url: res.url,
          category: route.category,
          pageNumber: i + 1,
          contentType: "html",
          body: res.body,
          headers: res.headers,
        };
      }
      return;
    }

    const res = await http.get(route.url, {
      recordKey: { storeId: "computechstore", filename: `${route.category}-page-1.html` },
    });
    yield {
      url: route.url,
      category: route.category,
      pageNumber: 1,
      contentType: "html",
      body: res.body,
      headers: res.headers,
    };
  },

  parse: parseComputechPage,
};
