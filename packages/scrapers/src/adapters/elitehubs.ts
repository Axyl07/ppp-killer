import type { RawListing, RawPage } from "../types.ts";
import { createShopifyAdapter, parseShopifyPage } from "./shopify.ts";

const ELITEHUBS_BASE_URL = "https://elitehubs.com";

export function parseElitehubsPage(page: RawPage): RawListing[] {
  return parseShopifyPage(page, ELITEHUBS_BASE_URL);
}

export const elitehubsAdapter = createShopifyAdapter({
  id: "elitehubs",
  name: "EliteHubs",
  baseUrl: ELITEHUBS_BASE_URL,
  minDelayMs: 2000,
  parserVersion: "shopify-v2",
  maxPages: 8,
  fixtureFiles: ["products-page-1.json"],
  collections: [
    { category: "cpu", handle: "processor", maxPages: 4 },
    { category: "motherboard", handle: "motherboard", maxPages: 8 },
    { category: "memory", handle: "ram", maxPages: 8 },
    { category: "storage", handle: "ssd", maxPages: 8 },
    { category: "gpu", handle: "graphic-cards", maxPages: 8 },
    { category: "case", handle: "pc-cabinet", maxPages: 8 },
    { category: "psu", handle: "atx-2-0-power-supply", maxPages: 4 },
    { category: "psu", handle: "atx-3-0-power-supply", maxPages: 2 },
    { category: "psu", handle: "atx-3-1-power-supply", maxPages: 2 },
    { category: "cpu_cooler", handle: "cpu-air-cooler", maxPages: 4 },
    { category: "cpu_cooler", handle: "aio-liquid-cooler", maxPages: 4 },
    { category: "monitor", handle: "monitor", maxPages: 8 },
  ],
});
