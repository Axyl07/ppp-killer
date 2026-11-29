import type { PoliteHttp } from "../polite-http.ts";
import type { RawListing, RawPage, StoreAdapter, StoreCategoryRoute } from "../types.ts";

interface WooStoreProduct {
  id?: number;
  name?: string;
  sku?: string;
  permalink?: string;
  is_in_stock?: boolean;
  is_purchasable?: boolean;
  prices?: {
    price?: string;
    regular_price?: string;
    sale_price?: string;
    currency_minor_unit?: number;
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#8211;|&ndash;/g, "-")
    .replace(/&#8217;|&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function parseMinorPrice(raw: string | undefined, minorUnit: number): number | undefined {
  if (!raw || !/^\d+$/.test(raw)) return undefined;
  const divisor = 10 ** minorUnit;
  const val = Math.round(Number(raw) / divisor);
  return Number.isFinite(val) && val > 0 ? val : undefined;
}

export function parsePrimeabgbPage(page: RawPage): RawListing[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(page.body);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) return [];

  const listings: RawListing[] = [];
  for (const rawItem of parsed) {
    if (!rawItem || typeof rawItem !== "object") continue;
    const item = rawItem as WooStoreProduct;
    if (!item.name || !item.permalink) continue;

    const minorUnit = item.prices?.currency_minor_unit ?? 0;
    const priceInr = parseMinorPrice(item.prices?.price, minorUnit);
    const regularPrice = parseMinorPrice(item.prices?.regular_price, minorUnit);
    const mrpInr = regularPrice && priceInr && regularPrice > priceInr ? regularPrice : undefined;

    const sku = (item.sku ?? "").trim();
    const retailerSku = sku.length > 0 ? sku : `primeabgb-${item.id ?? listings.length + 1}`;
    const stock =
      item.is_in_stock === false
        ? "out_of_stock"
        : item.is_in_stock === true
          ? "in_stock"
          : "unknown";

    listings.push({
      retailerSku,
      url: item.permalink,
      title: decodeHtmlEntities(item.name),
      ...(sku.length >= 3 ? { mpn: sku } : {}),
      ...(priceInr !== undefined ? { priceInr } : {}),
      ...(mrpInr !== undefined ? { mrpInr } : {}),
      stock,
      categoryHint: page.category,
    });
  }

  return listings;
}

const PRIMEABGB_CATEGORIES: StoreCategoryRoute[] = [
  {
    category: "cpu",
    url: "https://www.primeabgb.com/wp-json/wc/store/v1/products?category=cpu&per_page=100",
    fixtureFiles: ["cpu-page-1.json"],
  },
  {
    category: "gpu",
    url: "https://www.primeabgb.com/wp-json/wc/store/v1/products?category=graphic-cards-gpu&per_page=100",
    fixtureFiles: ["gpu-page-1.json"],
  },
  {
    category: "psu",
    url: "https://www.primeabgb.com/wp-json/wc/store/v1/products?category=power-supplies-smps&per_page=100",
    fixtureFiles: ["psu-page-1.json"],
  },
];

export const primeabgbAdapter: StoreAdapter = {
  id: "primeabgb",
  name: "PrimeABGB",
  baseUrl: "https://www.primeabgb.com",
  platform: "woocommerce",
  parserVersion: "primeabgb-woo-v1",
  source: "json-api",
  minDelayMs: 3000,
  categories: PRIMEABGB_CATEGORIES,

  async *listPages(route: StoreCategoryRoute, http: PoliteHttp): AsyncIterable<RawPage> {
    if (http.isFixtureMode()) {
      const files = route.fixtureFiles ?? [];
      for (let i = 0; i < files.length; i += 1) {
        const filename = files[i];
        if (!filename) continue;
        const res = http.readFixture("primeabgb", filename);
        yield {
          url: res.url,
          category: route.category,
          pageNumber: i + 1,
          contentType: "json",
          body: res.body,
          headers: res.headers,
        };
      }
      return;
    }

    const maxPages = 10;
    for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
      const sep = route.url.includes("?") ? "&" : "?";
      const pageUrl = `${route.url}${sep}page=${pageNumber}`;
      const res = await http.get(pageUrl, {
        recordKey: { storeId: "primeabgb", filename: `${route.category}-page-${pageNumber}.json` },
      });

      const page: RawPage = {
        url: pageUrl,
        category: route.category,
        pageNumber,
        contentType: "json",
        body: res.body,
        headers: res.headers,
      };
      const items = parsePrimeabgbPage(page);
      yield page;

      const totalPages = Number(res.headers["x-wp-totalpages"]);
      if (items.length === 0) break;
      if (Number.isFinite(totalPages) && pageNumber >= totalPages) break;
    }
  },

  parse: parsePrimeabgbPage,
};
