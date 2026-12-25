import type { PartCategory } from "@rig/schema";
import type { PoliteHttp } from "../polite-http.ts";
import type {
  RawListing,
  RawPage,
  StockStatus,
  StoreAdapter,
  StoreCategoryRoute,
} from "../types.ts";

export interface ShopifyVariant {
  id?: number | string;
  title?: string | null;
  sku?: string | null;
  available?: boolean | null;
  price?: string | number | null;
  compare_at_price?: string | number | null;
}

export interface ShopifyImage {
  src?: string | null;
}

export interface ShopifyProduct {
  id?: number | string;
  title?: string;
  handle?: string;
  vendor?: string;
  product_type?: string;
  tags?: string[] | string;
  images?: ShopifyImage[];
  variants?: ShopifyVariant[];
}

export interface ShopifyProductsPayload {
  products?: ShopifyProduct[];
}

export interface ShopifyCollectionRoute {
  category: PartCategory;
  handle: string;
  maxPages?: number;
}

export interface ShopifyAdapterConfig {
  id: string;
  name: string;
  baseUrl: string;
  minDelayMs?: number;
  parserVersion?: string;
  maxPages?: number;
  pageLimit?: number;
  fixtureFiles?: string[];
  collections?: ShopifyCollectionRoute[];
}

const DEFAULT_PAGE_LIMIT = 250;
const DEFAULT_MAX_PAGES = 12;

const NON_COMPONENT_PRODUCT_TYPE_RE =
  /\b(mouse|mice|mousepad|mouse\s*pad|keyboard|headset|headphone|earphone|earbud|chair|desk|table|webcam|microphone|mic|speaker|soundbar|gamepad|controller|joystick|laptop|notebook|router|networking|pendrive|flash\s*drive|cable|adapter|hub|dock|thermal\s*paste|case\s*fan|cooling\s*fan|prebuilt|custom\s*pc|gaming\s*pc|desktop\s*pc|accessory|accessories|merchandise)\b/i;

const NON_COMPONENT_TITLE_RE =
  /\b(gaming\s*chair|mouse\s*pad|mousepad|mechanical\s*keyboard|gaming\s*keyboard|gaming\s*mouse|wireless\s*mouse|gaming\s*headset|webcam|condenser\s*mic|microphone|gamepad|controller|laptop|notebook|prebuilt\s*pc|custom\s*pc|gaming\s*pc|desktop\s*pc)\b/i;

function matchCategoryFromText(text: string): PartCategory | null {
  if (!text) return null;

  // 1. CPU Cooler before CPU (titles contain "CPU")
  if (
    /\b(cpu\s*cooler|air\s*cooler|liquid\s*cooler|aio\s*cooler|aio\s*liquid|water\s*cooler|heatsink)\b/i.test(
      text,
    ) ||
    /\b(ag400|ak400|ag620|ak620|le520|ls520|ls720|nh-d15|nh-u12|nh-l9|hyper\s*212|peerless\s*assassin|phantom\s*spirit|liquid\s*freezer|kraken)\b/i.test(
      text,
    )
  ) {
    return "cpu_cooler";
  }

  // 2. Motherboard before CPU/Memory (titles mention AM5/LGA1700/DDR5)
  if (/\b(motherboard|mainboard|mobo)\b/i.test(text)) {
    return "motherboard";
  }

  // 3. GPU before Memory (titles mention 12GB GDDR6/GDDR7)
  if (
    /\b(graphics?\s*card|gpu|video\s*card|geforce\s*rtx|geforce\s*gtx|radeon\s*rx|intel\s*arc\s*[ab]\d{3})\b/i.test(
      text,
    )
  ) {
    return "gpu";
  }

  // 4. UPS before PSU (both relate to power)
  if (/\b(ups|uninterruptible\s*power|back-ups|power\s*backup)\b/i.test(text)) {
    return "ups";
  }

  // 5. PSU
  if (/\b(power\s*supply|smps|psu)\b/i.test(text)) {
    return "psu";
  }

  // 6. Monitor
  if (/\b(monitor|gaming\s*display|ultragear|mobiuz)\b/i.test(text)) {
    return "monitor";
  }

  // 7. Case / Cabinet
  if (
    /\b(cabinet|pc\s*case|computer\s*case|gaming\s*case|mid[\s-]?tower|full[\s-]?tower|mini[\s-]?itx\s*case|chassis)\b/i.test(
      text,
    )
  ) {
    return "case";
  }

  // 8. Storage
  if (
    /\b(ssd|nvme|hard\s*drive|hard\s*disk|hdd|solid\s*state|m\.2\s*2280|internal\s*storage)\b/i.test(
      text,
    )
  ) {
    return "storage";
  }

  // 9. Memory (RAM)
  if (/\b(ram|desktop\s*memory|pc\s*memory|memory\s*kit|ddr4|ddr5|udimm)\b/i.test(text)) {
    return "memory";
  }

  // 10. CPU
  if (/\b(processor|cpu|ryzen\s*[3579]|core\s*i[3579]|core\s*ultra\s*[579])\b/i.test(text)) {
    return "cpu";
  }

  return null;
}

export function inferShopifyCategory(
  productType: string | undefined,
  tags: string[] | string | undefined,
  title: string,
): PartCategory | null {
  const cleanType = (productType ?? "").trim();
  if (cleanType) {
    if (NON_COMPONENT_PRODUCT_TYPE_RE.test(cleanType)) return null;
    const fromType = matchCategoryFromText(cleanType);
    if (fromType) return fromType;
  }

  const cleanTitle = title.trim();
  if (NON_COMPONENT_TITLE_RE.test(cleanTitle)) return null;
  const fromTitle = matchCategoryFromText(cleanTitle);
  if (fromTitle) return fromTitle;

  const tagsText = Array.isArray(tags) ? tags.join(" ") : (tags ?? "");
  if (tagsText.trim()) {
    const fromTags = matchCategoryFromText(tagsText);
    if (fromTags) return fromTags;
  }

  return null;
}

function parseShopifyPrice(raw: string | number | null | undefined): number | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const num = typeof raw === "number" ? raw : Number(String(raw).replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(num)) return undefined;
  const rounded = Math.round(num);
  return rounded > 0 ? rounded : undefined;
}

export function parseShopifyPage(page: RawPage, baseUrl: string): RawListing[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(page.body);
  } catch {
    return [];
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
  const payload = parsed as ShopifyProductsPayload;
  if (!Array.isArray(payload.products)) return [];

  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const listings: RawListing[] = [];

  for (const product of payload.products) {
    if (!product || typeof product !== "object") continue;
    const baseTitle =
      typeof product.title === "string" ? product.title.replace(/\s+/g, " ").trim() : "";
    const handle = typeof product.handle === "string" ? product.handle.trim() : "";
    if (!baseTitle || !handle) continue;

    const isCollectionPage = page.url.includes("/collections/");
    const categoryHint =
      inferShopifyCategory(product.product_type, product.tags, baseTitle) ??
      (isCollectionPage &&
      !NON_COMPONENT_PRODUCT_TYPE_RE.test(product.product_type ?? "") &&
      !NON_COMPONENT_TITLE_RE.test(baseTitle)
        ? page.category
        : null);
    if (!categoryHint) continue;

    const variants = Array.isArray(product.variants) ? product.variants : [];
    const url = `${normalizedBase}/products/${handle}`;
    const rawImg = product.images?.[0]?.src;
    let imageUrl: string | undefined;
    if (typeof rawImg === "string" && rawImg.trim().length > 0) {
      const normalizedImg = rawImg.startsWith("//") ? `https:${rawImg}` : rawImg;
      if (/^https?:\/\//i.test(normalizedImg) && normalizedImg.length <= 600) {
        imageUrl = normalizedImg;
      }
    }

    for (const variant of variants) {
      if (!variant || typeof variant !== "object") continue;
      const skuId = variant.id ?? product.id;
      if (skuId === undefined || skuId === null) continue;
      const retailerSku = String(skuId).trim();
      if (!retailerSku) continue;

      const rawVariantTitle = typeof variant.title === "string" ? variant.title.trim() : "";
      const hasMeaningfulVariant =
        rawVariantTitle.length > 0 && rawVariantTitle.toLowerCase() !== "default title";
      const title =
        hasMeaningfulVariant && !baseTitle.toLowerCase().includes(rawVariantTitle.toLowerCase())
          ? `${baseTitle} (${rawVariantTitle})`
          : baseTitle;

      const sku = typeof variant.sku === "string" ? variant.sku.trim() : "";
      const priceInr = parseShopifyPrice(variant.price);
      const rawMrp = parseShopifyPrice(variant.compare_at_price);
      const mrpInr = rawMrp !== undefined && (!priceInr || rawMrp > priceInr) ? rawMrp : undefined;

      const stock: StockStatus =
        typeof variant.available === "boolean"
          ? variant.available
            ? "in_stock"
            : "out_of_stock"
          : "unknown";

      listings.push({
        retailerSku,
        url,
        title: title.slice(0, 400),
        ...(sku.length >= 2 && sku.length <= 120 ? { mpn: sku } : {}),
        ...(priceInr !== undefined ? { priceInr } : {}),
        ...(mrpInr !== undefined ? { mrpInr } : {}),
        stock,
        ...(hasMeaningfulVariant ? { variantLabel: rawVariantTitle.slice(0, 120) } : {}),
        ...(imageUrl ? { imageUrl } : {}),
        categoryHint,
      });
    }
  }

  return listings;
}

export function createShopifyAdapter(config: ShopifyAdapterConfig): StoreAdapter {
  const normalizedBase = config.baseUrl.replace(/\/+$/, "");
  const pageLimit = config.pageLimit ?? DEFAULT_PAGE_LIMIT;
  const maxPages = config.maxPages ?? DEFAULT_MAX_PAGES;
  const fixtureFiles = config.fixtureFiles ?? ["products-page-1.json"];

  const collectionMaxPages = new Map<string, number>();
  const categories: StoreCategoryRoute[] =
    config.collections && config.collections.length > 0
      ? config.collections.map((col, idx) => {
          const url = `${normalizedBase}/collections/${col.handle}/products.json?limit=${pageLimit}`;
          if (col.maxPages !== undefined) collectionMaxPages.set(url, col.maxPages);
          return {
            category: col.category,
            url,
            ...(idx === 0 ? { fixtureFiles } : {}),
          };
        })
      : [
          {
            category: "cpu",
            url: `${normalizedBase}/products.json?limit=${pageLimit}`,
            fixtureFiles,
          },
        ];

  return {
    id: config.id,
    name: config.name,
    baseUrl: normalizedBase,
    platform: "shopify",
    parserVersion: config.parserVersion ?? "shopify-v1",
    source: "json-api",
    minDelayMs: config.minDelayMs ?? 4000,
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

      const routeMaxPages = collectionMaxPages.get(route.url) ?? maxPages;
      for (let pageNumber = 1; pageNumber <= routeMaxPages; pageNumber += 1) {
        const sep = route.url.includes("?") ? "&" : "?";
        const pageUrl = `${route.url}${sep}page=${pageNumber}`;
        const slugPrefix = route.url.includes("/collections/")
          ? `${route.url.split("/collections/")[1]?.split("/")[0] ?? route.category}-`
          : "products-";
        const res = await http.get(pageUrl, {
          recordKey: {
            storeId: config.id,
            filename: `${slugPrefix}page-${pageNumber}.json`,
          },
        });

        const page: RawPage = {
          url: pageUrl,
          category: route.category,
          pageNumber,
          contentType: "json",
          body: res.body,
          headers: res.headers,
        };
        yield page;

        let rawCount = 0;
        try {
          const payload = JSON.parse(res.body) as ShopifyProductsPayload;
          rawCount = Array.isArray(payload?.products) ? payload.products.length : 0;
        } catch {
          rawCount = 0;
        }
        if (rawCount === 0 || rawCount < pageLimit) break;
      }
    },

    parse(page: RawPage): RawListing[] {
      return parseShopifyPage(page, normalizedBase);
    },
  };
}
