import type { PartCategory } from "@rig/schema";
import * as cheerio from "cheerio";
import type { PoliteHttp } from "../polite-http.ts";
import type {
  RawListing,
  RawPage,
  StockStatus,
  StoreAdapter,
  StoreCategoryRoute,
} from "../types.ts";

interface WooStoreProduct {
  id?: number;
  name?: string;
  sku?: string;
  permalink?: string;
  is_in_stock?: boolean;
  is_purchasable?: boolean;
  images?: Array<{ src?: string; thumbnail?: string }>;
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

export function parseInrAmount(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const match = raw.match(/\d[\d,]*(?:\.\d+)?/);
  if (!match) return undefined;
  const val = Math.round(Number(match[0].replace(/,/g, "")));
  return Number.isFinite(val) && val > 0 ? val : undefined;
}

export function parseWooStorePage(page: RawPage, storeId: string): RawListing[] {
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
    const retailerSku = sku.length > 0 ? sku : `${storeId}-${item.id ?? listings.length + 1}`;
    const stock: StockStatus =
      item.is_in_stock === false
        ? "out_of_stock"
        : item.is_in_stock === true
          ? "in_stock"
          : "unknown";

    const rawImg = item.images?.[0]?.thumbnail ?? item.images?.[0]?.src;
    const imageUrl =
      typeof rawImg === "string" && /^https?:\/\//i.test(rawImg) && rawImg.length <= 600
        ? rawImg
        : undefined;

    listings.push({
      retailerSku: retailerSku.slice(0, 160),
      url: item.permalink,
      title: decodeHtmlEntities(item.name).slice(0, 400),
      ...(sku.length >= 3 && sku.length <= 120 ? { mpn: sku } : {}),
      ...(priceInr !== undefined ? { priceInr } : {}),
      ...(mrpInr !== undefined ? { mrpInr } : {}),
      stock,
      ...(imageUrl ? { imageUrl } : {}),
      categoryHint: page.category,
    });
  }

  return listings;
}

export interface WooStoreCategorySpec {
  category: PartCategory;
  /** WooCommerce category slug or numeric ID */
  categoryParam: string | number;
  fixtureFiles?: string[];
  maxPages?: number;
}

export interface WooStoreAdapterConfig {
  id: string;
  name: string;
  baseUrl: string;
  minDelayMs?: number;
  parserVersion?: string;
  perPage?: number;
  defaultMaxPages?: number;
  categories: WooStoreCategorySpec[];
}

export function createWooStoreAdapter(config: WooStoreAdapterConfig): StoreAdapter {
  const normalizedBase = config.baseUrl.replace(/\/+$/, "");
  const perPage = config.perPage ?? 100;
  const defaultMaxPages = config.defaultMaxPages ?? 4;
  const maxPagesByUrl = new Map<string, number>();

  const categories: StoreCategoryRoute[] = config.categories.map((c) => {
    const url = `${normalizedBase}/wp-json/wc/store/v1/products?category=${encodeURIComponent(String(c.categoryParam))}&per_page=${perPage}`;
    if (c.maxPages !== undefined) maxPagesByUrl.set(url, c.maxPages);
    return {
      category: c.category,
      url,
      ...(c.fixtureFiles ? { fixtureFiles: c.fixtureFiles } : {}),
    };
  });

  const parse = (page: RawPage) => parseWooStorePage(page, config.id);

  return {
    id: config.id,
    name: config.name,
    baseUrl: normalizedBase,
    platform: "woocommerce",
    parserVersion: config.parserVersion ?? `${config.id}-woo-v1`,
    source: "json-api",
    minDelayMs: config.minDelayMs ?? 3000,
    categories,

    async *listPages(route: StoreCategoryRoute, http: PoliteHttp): AsyncIterable<RawPage> {
      if (http.isFixtureMode()) {
        const files = route.fixtureFiles ?? [];
        for (let i = 0; i < files.length; i += 1) {
          const filename = files[i];
          if (!filename) continue;
          const res = http.readFixture(config.id, filename);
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

      const maxPages = maxPagesByUrl.get(route.url) ?? defaultMaxPages;
      for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
        const sep = route.url.includes("?") ? "&" : "?";
        const pageUrl = `${route.url}${sep}page=${pageNumber}`;
        const res = await http.get(pageUrl, {
          recordKey: { storeId: config.id, filename: `${route.category}-page-${pageNumber}.json` },
        });

        const page: RawPage = {
          url: pageUrl,
          category: route.category,
          pageNumber,
          contentType: "json",
          body: res.body,
          headers: res.headers,
        };
        const items = parse(page);
        yield page;

        const totalPages = Number(res.headers["x-wp-totalpages"]);
        if (items.length === 0) break;
        if (Number.isFinite(totalPages) && pageNumber >= totalPages) break;
      }
    },

    parse,
  };
}

/**
 * Shared WooCommerce HTML category parser for stores whose /wp-json/wc/store API is disabled (403)
 * while category HTML pages are publicly accessible (e.g. Gamesncomps, Variety Infotech).
 */
export function parseWooHtmlPage(page: RawPage, baseUrl: string): RawListing[] {
  const $ = cheerio.load(page.body);
  const listings: RawListing[] = [];
  const seenUrls = new Set<string>();

  $(".type-product, li.product, .product-grid-item").each((_, el) => {
    const card = $(el);
    if (card.parents(".type-product, li.product, .product-grid-item").length > 0) {
      return;
    }

    const titleEl = card
      .find(
        ".wd-entities-title a, .woocommerce-loop-product__title a, h2.woocommerce-loop-product__title, h3.wd-entities-title a, h2 a, h3 a",
      )
      .first();
    const linkEl = card
      .find(
        ".wd-entities-title a, a.woocommerce-LoopProduct-link, a.product-image-link, a[href*='/product/']",
      )
      .first();

    const rawHref = titleEl.attr("href") ?? linkEl.attr("href") ?? "";
    let url: string | null = null;
    try {
      url = rawHref ? new URL(rawHref, baseUrl).toString() : null;
    } catch {
      url = null;
    }

    const title = (titleEl.text() || linkEl.attr("aria-label") || linkEl.text())
      .replace(/\s+/g, " ")
      .trim();

    if (!title || title.length < 2 || !url || seenUrls.has(url)) return;
    seenUrls.add(url);

    const priceBox = card.find(".price").first();
    const saleText = priceBox.find("ins .woocommerce-Price-amount, ins bdi").first().text();
    const regText = priceBox.find("del .woocommerce-Price-amount, del bdi").first().text();
    const plainText = priceBox
      .clone()
      .find("del, .screen-reader-text")
      .remove()
      .end()
      .find(".woocommerce-Price-amount, bdi")
      .first()
      .text();

    const salePrice = parseInrAmount(saleText);
    const regPrice = parseInrAmount(regText);
    const plainPrice = parseInrAmount(plainText || priceBox.text());

    const priceInr = salePrice ?? plainPrice;
    const mrpInr = regPrice && priceInr && regPrice > priceInr ? regPrice : undefined;

    const classAttr = (card.attr("class") ?? "").toLowerCase();
    const cardText = card.text().toLowerCase();
    let stock: StockStatus = "in_stock";
    if (
      /\boutofstock\b/.test(classAttr) ||
      cardText.includes("out of stock") ||
      cardText.includes("sold out")
    ) {
      stock = "out_of_stock";
    } else if (/\binstock\b/.test(classAttr)) {
      stock = "in_stock";
    }

    const postIdMatch = classAttr.match(/\bpost-(\d+)\b/);
    const dataId = card.attr("data-id") ?? card.find("[data-product_id]").attr("data-product_id");
    const slug =
      new URL(url).pathname
        .replace(/^\/|\/$/g, "")
        .split("/")
        .pop() ?? "item";
    const retailerSku = (dataId ?? postIdMatch?.[1] ?? slug).trim().slice(0, 160);
    const dataSku = card.find("[data-product_sku]").attr("data-product_sku")?.trim();

    const rawImg =
      card.find("img").first().attr("data-src") ??
      card.find("img").first().attr("data-lazy-src") ??
      card.find("img").first().attr("src");
    let imageUrl: string | undefined;
    if (rawImg && !rawImg.startsWith("data:")) {
      try {
        const resolved = new URL(rawImg, baseUrl).toString();
        if (/^https?:\/\//i.test(resolved) && resolved.length <= 600) imageUrl = resolved;
      } catch {
        // ignore bad image urls
      }
    }

    listings.push({
      retailerSku,
      url,
      title: title.slice(0, 400),
      ...(dataSku && dataSku.length >= 3 && dataSku.length <= 120 ? { mpn: dataSku } : {}),
      ...(priceInr !== undefined ? { priceInr } : {}),
      ...(mrpInr !== undefined ? { mrpInr } : {}),
      stock,
      ...(imageUrl ? { imageUrl } : {}),
      categoryHint: page.category,
    });
  });

  return listings;
}

export interface WooHtmlAdapterConfig {
  id: string;
  name: string;
  baseUrl: string;
  minDelayMs?: number;
  parserVersion?: string;
  maxPages?: number;
  categories: StoreCategoryRoute[];
}

export function createWooHtmlAdapter(config: WooHtmlAdapterConfig): StoreAdapter {
  const normalizedBase = config.baseUrl.replace(/\/+$/, "");
  const maxPages = config.maxPages ?? 3;
  const parse = (page: RawPage) => parseWooHtmlPage(page, normalizedBase);

  return {
    id: config.id,
    name: config.name,
    baseUrl: normalizedBase,
    platform: "woocommerce",
    parserVersion: config.parserVersion ?? `${config.id}-woo-html-v1`,
    source: "html",
    minDelayMs: config.minDelayMs ?? 3500,
    categories: config.categories,

    async *listPages(route: StoreCategoryRoute, http: PoliteHttp): AsyncIterable<RawPage> {
      if (http.isFixtureMode()) {
        const files = route.fixtureFiles ?? [];
        for (let i = 0; i < files.length; i += 1) {
          const filename = files[i];
          if (!filename) continue;
          const res = http.readFixture(config.id, filename);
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

      const baseRoute = route.url.replace(/\/+$/, "");
      for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
        const pageUrl = pageNumber === 1 ? `${baseRoute}/` : `${baseRoute}/page/${pageNumber}/`;
        let res: Awaited<ReturnType<PoliteHttp["get"]>>;
        try {
          res = await http.get(pageUrl, {
            recordKey: {
              storeId: config.id,
              filename: `${route.category}-page-${pageNumber}.html`,
            },
          });
        } catch (err) {
          // Stop pagination gracefully on 404 for page > 1
          if (pageNumber > 1 && err instanceof Error && err.message.includes("HTTP 404")) {
            break;
          }
          throw err;
        }

        const page: RawPage = {
          url: pageUrl,
          category: route.category,
          pageNumber,
          contentType: "html",
          body: res.body,
          headers: res.headers,
        };
        const items = parse(page);
        yield page;

        const $ = cheerio.load(res.body);
        const hasNext =
          $("a.next.page-numbers, a[rel='next']").length > 0 ||
          $(`a[href*="/page/${pageNumber + 1}/"]`).length > 0;
        if (items.length === 0 || !hasNext) break;
      }
    },

    parse,
  };
}
