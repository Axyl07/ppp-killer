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
  minDelayMs: 4000,
  parserVersion: "shopify-v1",
  maxPages: 12,
  fixtureFiles: ["products-page-1.json"],
});
