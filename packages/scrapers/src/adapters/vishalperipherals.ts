import type { RawListing, RawPage } from "../types.ts";
import { createShopifyAdapter, parseShopifyPage } from "./shopify.ts";

const VISHAL_BASE_URL = "https://vishalperipherals.com";

export function parseVishalperipheralsPage(page: RawPage): RawListing[] {
  return parseShopifyPage(page, VISHAL_BASE_URL);
}

export const vishalperipheralsAdapter = createShopifyAdapter({
  id: "vishalperipherals",
  name: "Vishal Peripherals",
  baseUrl: VISHAL_BASE_URL,
  minDelayMs: 4000,
  parserVersion: "shopify-v1",
  maxPages: 12,
  fixtureFiles: ["products-page-1.json"],
});
