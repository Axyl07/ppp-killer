import type { RawListing, RawPage } from "../types.ts";
import { createWooStoreAdapter, parseWooStorePage } from "./woocommerce.ts";

export function parsePrimeabgbPage(page: RawPage): RawListing[] {
  return parseWooStorePage(page, "primeabgb");
}

export const primeabgbAdapter = createWooStoreAdapter({
  id: "primeabgb",
  name: "PrimeABGB",
  baseUrl: "https://www.primeabgb.com",
  minDelayMs: 3000,
  parserVersion: "primeabgb-woo-v2",
  perPage: 100,
  defaultMaxPages: 3,
  categories: [
    { category: "cpu", categoryParam: "cpu-processor", fixtureFiles: ["cpu-page-1.json"] },
    { category: "motherboard", categoryParam: "motherboards" },
    { category: "memory", categoryParam: "ram-memory" },
    { category: "storage", categoryParam: "ssd" },
    { category: "gpu", categoryParam: "graphic-cards-gpu", fixtureFiles: ["gpu-page-1.json"] },
    { category: "case", categoryParam: "pc-cases-cabinet" },
    { category: "psu", categoryParam: "power-supplies-smps", fixtureFiles: ["psu-page-1.json"] },
    { category: "cpu_cooler", categoryParam: "cpu-cooler" },
    { category: "monitor", categoryParam: "led-monitors" },
    { category: "ups", categoryParam: "ups", maxPages: 1 },
  ],
});
