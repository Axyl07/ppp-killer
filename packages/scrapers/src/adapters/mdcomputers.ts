import * as cheerio from "cheerio";
import type { PoliteHttp } from "../polite-http.ts";
import type {
  RawListing,
  RawPage,
  StockStatus,
  StoreAdapter,
  StoreCategoryRoute,
} from "../types.ts";

function parseInrPriceText(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const match = raw.match(/\d[\d,]*(?:\.\d+)?/);
  if (!match) return undefined;
  const parsed = Math.round(Number(match[0].replace(/,/g, "")));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function normalizeUrl(href: string, baseUrl: string): string | null {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return null;
  }
}

function extractSkuFromUrlOrAttr(url: string, dataSku?: string): string {
  if (dataSku && dataSku.trim().length > 0) return dataSku.trim();
  const parsed = new URL(url);
  const slug =
    parsed.pathname
      .replace(/^\/|\/$/g, "")
      .split("/")
      .pop() ?? "item";
  return slug.replace(/\.html$/i, "");
}

function parseJsonLdProducts(
  $: cheerio.CheerioAPI,
): Map<string, { sku?: string; mpn?: string; priceInr?: number; stock?: StockStatus }> {
  const byUrl = new Map<
    string,
    { sku?: string; mpn?: string; priceInr?: number; stock?: StockStatus }
  >();

  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text().trim();
    if (!raw) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
    while (queue.length > 0) {
      const node = queue.shift();
      if (!node || typeof node !== "object") continue;
      const obj = node as Record<string, unknown>;
      if (Array.isArray(obj["@graph"])) {
        queue.push(...obj["@graph"]);
      }
      if (obj["@type"] === "ItemList" && Array.isArray(obj.itemListElement)) {
        for (const elItem of obj.itemListElement) {
          if (elItem && typeof elItem === "object") {
            const listObj = elItem as Record<string, unknown>;
            if (listObj.item) queue.push(listObj.item);
            else queue.push(listObj);
          }
        }
      }
      if (obj["@type"] === "Product" && typeof obj.url === "string") {
        const offers = (obj.offers && typeof obj.offers === "object" ? obj.offers : undefined) as
          | Record<string, unknown>
          | undefined;
        const price =
          typeof offers?.price === "number"
            ? Math.round(offers.price)
            : typeof offers?.price === "string"
              ? parseInrPriceText(offers.price)
              : undefined;
        const avail = typeof offers?.availability === "string" ? offers.availability : "";
        const stock: StockStatus | undefined = avail.includes("InStock")
          ? "in_stock"
          : avail.includes("OutOfStock")
            ? "out_of_stock"
            : avail.includes("PreOrder")
              ? "preorder"
              : undefined;
        byUrl.set(obj.url, {
          ...(typeof obj.sku === "string" ? { sku: obj.sku.trim() } : {}),
          ...(typeof obj.mpn === "string" ? { mpn: obj.mpn.trim() } : {}),
          ...(price !== undefined ? { priceInr: price } : {}),
          ...(stock !== undefined ? { stock } : {}),
        });
      }
    }
  });

  return byUrl;
}

/**
 * Shared OpenCart HTML + JSON-LD parser (reused by MDComputers in M4 and Vedant in M8).
 */
export function parseOpenCartPage(page: RawPage, baseUrl: string): RawListing[] {
  const $ = cheerio.load(page.body);
  const ldByUrl = parseJsonLdProducts($);
  const listings: RawListing[] = [];

  $(".product-layout, .product-thumb, .product-grid-item").each((_, el) => {
    const card = $(el);
    // Avoid double-matching nested product cards
    if (
      card.hasClass("product-thumb") &&
      card.closest(".product-layout, .product-grid-item").length > 0
    ) {
      return;
    }

    const titleAnchor = card
      .find("h4 a, .name a, .product-title a, .product-entities-title a, h3 a")
      .first();
    const title = titleAnchor.text().replace(/\s+/g, " ").trim();
    const rawHref = titleAnchor.attr("href") ?? "";
    const url = rawHref ? normalizeUrl(rawHref, baseUrl) : null;
    if (!title || !url) return;

    const ld = ldByUrl.get(url);

    const priceNew =
      parseInrPriceText(card.find(".price-new").first().text()) ??
      parseInrPriceText(card.find(".price .ins .amount, .price ins").first().text()) ??
      parseInrPriceText(card.find(".price-normal").first().text());
    const priceOld =
      parseInrPriceText(card.find(".price-old").first().text()) ??
      parseInrPriceText(card.find(".price .del .amount, .price del").first().text());
    const pricePlain =
      priceNew ??
      parseInrPriceText(
        card
          .find(".price")
          .first()
          .clone()
          .children(".price-old, .price-tax, .del, del, .mr-off")
          .remove()
          .end()
          .text(),
      );

    const priceInr = priceNew ?? pricePlain ?? ld?.priceInr;
    const mrpInr = priceOld && priceInr && priceOld > priceInr ? priceOld : undefined;

    const cardText = card.text().toLowerCase();
    const stockBadge = card
      .find(".stock-status, .label-out-of-stock, .out-of-stock")
      .text()
      .toLowerCase();
    const cartDisabled = card.find("button[disabled], .btn-cart[disabled]").length > 0;

    let stock: StockStatus = ld?.stock ?? "in_stock";
    if (stockBadge.includes("out of stock") || cardText.includes("out of stock") || cartDisabled) {
      stock = "out_of_stock";
    } else if (stockBadge.includes("pre-order") || cardText.includes("pre-order")) {
      stock = "preorder";
    }

    const dataSku = card.attr("data-sku") ?? card.attr("data-product-id") ?? ld?.sku;
    const modelMatch = card.text().match(/\bModel:\s*([A-Za-z0-9._-]{4,40})\b/i);
    const mpn = card.attr("data-mpn") ?? ld?.mpn ?? modelMatch?.[1];
    const retailerSku = extractSkuFromUrlOrAttr(url, dataSku);

    const rawImg =
      card.find("img").first().attr("data-src") ?? card.find("img").first().attr("src");
    const imageUrl =
      rawImg && !rawImg.startsWith("data:")
        ? (normalizeUrl(rawImg, baseUrl) ?? undefined)
        : undefined;

    listings.push({
      retailerSku,
      url,
      title,
      ...(mpn && mpn.trim().length >= 3 ? { mpn: mpn.trim() } : {}),
      ...(priceInr !== undefined ? { priceInr } : {}),
      ...(mrpInr !== undefined ? { mrpInr } : {}),
      stock,
      ...(imageUrl && imageUrl.length <= 600 ? { imageUrl } : {}),
      categoryHint: page.category,
    });
  });

  return listings;
}

export function parseMdcomputersPage(page: RawPage): RawListing[] {
  return parseOpenCartPage(page, "https://mdcomputers.in");
}

const MDCOMPUTERS_CATEGORIES: StoreCategoryRoute[] = [
  {
    category: "cpu",
    url: "https://mdcomputers.in/processor",
    fixtureFiles: ["cpu-page-1.html"],
  },
  {
    category: "motherboard",
    url: "https://mdcomputers.in/motherboard",
  },
  {
    category: "memory",
    url: "https://mdcomputers.in/memory",
  },
  {
    category: "storage",
    url: "https://mdcomputers.in/storage",
  },
  {
    category: "gpu",
    url: "https://mdcomputers.in/graphics-card",
    fixtureFiles: ["gpu-page-1.html"],
  },
  {
    category: "case",
    url: "https://mdcomputers.in/cabinet",
  },
  {
    category: "psu",
    url: "https://mdcomputers.in/smps",
    fixtureFiles: ["psu-page-1.html"],
  },
  {
    category: "cpu_cooler",
    url: "https://mdcomputers.in/cooling-system",
  },
  {
    category: "monitor",
    url: "https://mdcomputers.in/monitor",
  },
  {
    category: "ups",
    url: "https://mdcomputers.in/ups",
  },
];

export const mdcomputersAdapter: StoreAdapter = {
  id: "mdcomputers",
  name: "MDComputers",
  baseUrl: "https://mdcomputers.in",
  platform: "opencart",
  parserVersion: "mdcomputers-opencart-v1",
  source: "html",
  minDelayMs: 3500,
  categories: MDCOMPUTERS_CATEGORIES,

  async *listPages(route: StoreCategoryRoute, http: PoliteHttp): AsyncIterable<RawPage> {
    if (http.isFixtureMode()) {
      const files = route.fixtureFiles ?? [];
      for (let i = 0; i < files.length; i += 1) {
        const filename = files[i];
        if (!filename) continue;
        const res = http.readFixture("mdcomputers", filename);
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

    const maxPages = 8;
    for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
      const pageUrl = pageNumber === 1 ? route.url : `${route.url}?page=${pageNumber}`;
      const res = await http.get(pageUrl, {
        recordKey: {
          storeId: "mdcomputers",
          filename: `${route.category}-page-${pageNumber}.html`,
        },
      });

      const page: RawPage = {
        url: pageUrl,
        category: route.category,
        pageNumber,
        contentType: "html",
        body: res.body,
        headers: res.headers,
      };
      const items = parseMdcomputersPage(page);
      yield page;

      const $ = cheerio.load(res.body);
      const hasNext =
        $('a[rel="next"]').length > 0 ||
        $(".pagination a")
          .toArray()
          .some((a) => $(a).text().trim() === ">" || $(a).text().trim().toLowerCase() === "next");
      if (items.length === 0 || !hasNext) break;
    }
  },

  parse: parseMdcomputersPage,
};
