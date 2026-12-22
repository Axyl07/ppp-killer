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
  minDelayMs: 3500,
  parserVersion: "shopify-v2",
  maxPages: 4,
  fixtureFiles: ["products-page-1.json"],
  collections: [
    { category: "cpu", handle: "processors", maxPages: 2 },
    { category: "motherboard", handle: "motherboards", maxPages: 3 },
    { category: "memory", handle: "ram", maxPages: 3 },
    { category: "storage", handle: "ssd", maxPages: 3 },
    { category: "gpu", handle: "graphic-cards", maxPages: 3 },
    { category: "case", handle: "cabinets", maxPages: 4 },
    { category: "psu", handle: "power-supply", maxPages: 2 },
    { category: "cpu_cooler", handle: "cpu-air-cooler", maxPages: 2 },
    { category: "cpu_cooler", handle: "liquid-cooler", maxPages: 2 },
    { category: "monitor", handle: "monitors", maxPages: 3 },
    { category: "ups", handle: "ups", maxPages: 2 },
    { category: "ups", handle: "back-ups-battery-backup", maxPages: 1 },
    { category: "ups", handle: "easy-ups", maxPages: 1 },
  ],
});
