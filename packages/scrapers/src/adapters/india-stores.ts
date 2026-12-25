import type { PoliteHttp } from "../polite-http.ts";
import type { RawPage, StoreAdapter, StoreCategoryRoute } from "../types.ts";
import { parseOpenCartPage } from "./mdcomputers.ts";
import { createShopifyAdapter } from "./shopify.ts";
import { createWooHtmlAdapter, createWooStoreAdapter } from "./woocommerce.ts";

function createCleanOpenCartAdapter(config: {
  id: string;
  name: string;
  baseUrl: string;
  minDelayMs?: number;
  categories: StoreCategoryRoute[];
}): StoreAdapter {
  const normalizedBase = config.baseUrl.replace(/\/+$/, "");
  return {
    id: config.id,
    name: config.name,
    baseUrl: normalizedBase,
    platform: "opencart",
    parserVersion: `${config.id}-opencart-v1`,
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

      const res = await http.get(route.url, {
        recordKey: { storeId: config.id, filename: `${route.category}-page-1.html` },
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

    parse(page: RawPage) {
      return parseOpenCartPage(page, normalizedBase);
    },
  };
}

/** GitHub Actions-safe Shopify store */
export const tpstechAdapter = createShopifyAdapter({
  id: "tpstech",
  name: "TPSTech",
  baseUrl: "https://www.tpstech.in",
  minDelayMs: 2000,
  parserVersion: "shopify-v2",
  maxPages: 6,
  collections: [
    { category: "cpu", handle: "processors", maxPages: 3 },
    { category: "motherboard", handle: "motherboard", maxPages: 4 },
    { category: "memory", handle: "desktop-memory", maxPages: 4 },
    { category: "storage", handle: "nvme-ssds", maxPages: 4 },
    { category: "storage", handle: "ssd", maxPages: 2 },
    { category: "gpu", handle: "graphics-card", maxPages: 4 },
    { category: "case", handle: "cabinets-all", maxPages: 4 },
    { category: "psu", handle: "power-supply", maxPages: 3 },
    { category: "cpu_cooler", handle: "cpu-coolers", maxPages: 3 },
    { category: "monitor", handle: "monitor", maxPages: 4 },
  ],
});

/** GitHub Actions-safe WooCommerce Store API */
export const networkitstoreAdapter = createWooStoreAdapter({
  id: "networkitstore",
  name: "Network IT Store",
  baseUrl: "https://networkitstore.in",
  minDelayMs: 3000,
  perPage: 100,
  defaultMaxPages: 2,
  categories: [
    { category: "cpu", categoryParam: 82 },
    { category: "motherboard", categoryParam: 17 },
    { category: "memory", categoryParam: 164 },
    { category: "storage", categoryParam: 58 },
    { category: "gpu", categoryParam: 144 },
    { category: "case", categoryParam: 188 },
    { category: "psu", categoryParam: 73 },
    { category: "cpu_cooler", categoryParam: 4802 },
    { category: "monitor", categoryParam: 124 },
  ],
});

/** GitHub Actions-safe OpenCart (clean base URLs only per robots.txt) */
export const tlggamingAdapter = createCleanOpenCartAdapter({
  id: "tlggaming",
  name: "TlgGaming",
  baseUrl: "https://tlggaming.com",
  minDelayMs: 3500,
  categories: [
    { category: "cpu", url: "https://tlggaming.com/processors" },
    { category: "motherboard", url: "https://tlggaming.com/motherboards" },
    { category: "memory", url: "https://tlggaming.com/memory-ram" },
    { category: "storage", url: "https://tlggaming.com/hdd-and-ssd/ssd" },
    { category: "gpu", url: "https://tlggaming.com/graphic-cards" },
    { category: "case", url: "https://tlggaming.com/pc-cabinets" },
    { category: "psu", url: "https://tlggaming.com/power-supply-smps" },
    { category: "cpu_cooler", url: "https://tlggaming.com/cooling-system/cpu-cooler" },
    { category: "monitor", url: "https://tlggaming.com/monitors" },
  ],
});

/** India-IP WooCommerce Store API */
export const pcstudioAdapter = createWooStoreAdapter({
  id: "pcstudio",
  name: "PCStudio",
  baseUrl: "https://www.pcstudio.in",
  minDelayMs: 2000,
  perPage: 100,
  defaultMaxPages: 8,
  categories: [
    { category: "cpu", categoryParam: 113 },
    { category: "motherboard", categoryParam: 18 },
    { category: "memory", categoryParam: 188 },
    { category: "storage", categoryParam: 259 },
    { category: "gpu", categoryParam: 48 },
    { category: "case", categoryParam: 73 },
    { category: "psu", categoryParam: 53 },
    { category: "cpu_cooler", categoryParam: 147 },
    { category: "monitor", categoryParam: 211 },
    { category: "ups", categoryParam: 1141, maxPages: 1 },
  ],
});

/** India-IP WooCommerce HTML (sclgaming.in/robots.txt disallows /wp-json/) */
export const sclgamingAdapter = createWooHtmlAdapter({
  id: "sclgaming",
  name: "SCLGaming",
  baseUrl: "https://sclgaming.in",
  minDelayMs: 2000,
  maxPages: 8,
  categories: [
    { category: "cpu", url: "https://sclgaming.in/product-category/processor/" },
    { category: "motherboard", url: "https://sclgaming.in/product-category/motherboard/" },
    { category: "memory", url: "https://sclgaming.in/product-category/ram/" },
    { category: "storage", url: "https://sclgaming.in/product-category/storage/" },
    { category: "gpu", url: "https://sclgaming.in/product-category/graphics-card/" },
    { category: "case", url: "https://sclgaming.in/product-category/cabinet/" },
    { category: "psu", url: "https://sclgaming.in/product-category/power-supply/" },
    { category: "cpu_cooler", url: "https://sclgaming.in/product-category/cooler/" },
    { category: "monitor", url: "https://sclgaming.in/product-category/monitor/" },
    { category: "ups", url: "https://sclgaming.in/product-category/ups/" },
  ],
});

/** India-IP OpenCart (clean base URLs only per robots.txt) */
export const theitdepotAdapter = createCleanOpenCartAdapter({
  id: "theitdepot",
  name: "The ITDepot",
  baseUrl: "https://www.theitdepot.com",
  minDelayMs: 3500,
  categories: [
    { category: "cpu", url: "https://www.theitdepot.com/Processor" },
    { category: "motherboard", url: "https://www.theitdepot.com/Motherboard" },
    { category: "memory", url: "https://www.theitdepot.com/Memory" },
    { category: "storage", url: "https://www.theitdepot.com/All_Storage" },
    { category: "gpu", url: "https://www.theitdepot.com/Graphic_Card" },
    { category: "psu", url: "https://www.theitdepot.com/SMPS" },
    { category: "cpu_cooler", url: "https://www.theitdepot.com/Cooling_system" },
    { category: "monitor", url: "https://www.theitdepot.com/Monitor" },
    { category: "ups", url: "https://www.theitdepot.com/UPS" },
  ],
});

/** India-IP WooCommerce HTML */
export const gamesncompsAdapter = createWooHtmlAdapter({
  id: "gamesncomps",
  name: "Gamesncomps",
  baseUrl: "https://gamesncomps.com",
  minDelayMs: 3500,
  maxPages: 3,
  categories: [
    { category: "cpu", url: "https://gamesncomps.com/product-category/cpu/" },
    { category: "motherboard", url: "https://gamesncomps.com/product-category/motherboard/" },
    { category: "memory", url: "https://gamesncomps.com/product-category/memory/" },
    { category: "storage", url: "https://gamesncomps.com/product-category/storage/" },
    { category: "gpu", url: "https://gamesncomps.com/product-category/graphics-card/" },
    { category: "case", url: "https://gamesncomps.com/product-category/cabinet/" },
    { category: "psu", url: "https://gamesncomps.com/product-category/power-supply/" },
    { category: "cpu_cooler", url: "https://gamesncomps.com/product-category/cpu-cooler/" },
    { category: "monitor", url: "https://gamesncomps.com/product-category/monitor/" },
  ],
});

/** India-IP WooCommerce HTML */
export const varietyinfotechAdapter = createWooHtmlAdapter({
  id: "varietyinfotech",
  name: "Variety Infotech",
  baseUrl: "https://varietyinfotech.com",
  minDelayMs: 2000,
  maxPages: 8,
  categories: [
    { category: "cpu", url: "https://varietyinfotech.com/product-category/processor/" },
    { category: "motherboard", url: "https://varietyinfotech.com/product-category/motherboard/" },
    { category: "memory", url: "https://varietyinfotech.com/product-category/memory-ram/" },
    { category: "storage", url: "https://varietyinfotech.com/product-category/storage/" },
    { category: "gpu", url: "https://varietyinfotech.com/product-category/graphics-card/" },
    { category: "case", url: "https://varietyinfotech.com/product-category/cabinet-case/" },
    { category: "psu", url: "https://varietyinfotech.com/product-category/power-supply/" },
    { category: "cpu_cooler", url: "https://varietyinfotech.com/product-category/cooling-system/" },
    { category: "monitor", url: "https://varietyinfotech.com/product-category/monitor/" },
  ],
});
