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
  minDelayMs: 2000,
  parserVersion: "shopify-v2",
  maxPages: 8,
  fixtureFiles: ["products-page-1.json"],
  collections: [
    { category: "cpu", handle: "processors", maxPages: 4 },
    { category: "motherboard", handle: "motherboards", maxPages: 8 },
    { category: "memory", handle: "ram", maxPages: 8 },
    { category: "storage", handle: "ssd", maxPages: 8 },
    { category: "gpu", handle: "graphic-cards", maxPages: 8 },
    { category: "case", handle: "cabinets", maxPages: 8 },
    { category: "psu", handle: "power-supply", maxPages: 4 },
    { category: "cpu_cooler", handle: "cpu-air-cooler", maxPages: 4 },
    { category: "cpu_cooler", handle: "liquid-cooler", maxPages: 4 },
    { category: "monitor", handle: "monitors", maxPages: 8 },
    { category: "ups", handle: "ups", maxPages: 2 },
    { category: "ups", handle: "back-ups-battery-backup", maxPages: 1 },
    { category: "ups", handle: "easy-ups", maxPages: 1 },
  ],
});
