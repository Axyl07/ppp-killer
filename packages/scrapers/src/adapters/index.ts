import type { RetailerId, StoreAdapter } from "../types.ts";
import { elitehubsAdapter } from "./elitehubs.ts";
import { mdcomputersAdapter } from "./mdcomputers.ts";
import { primeabgbAdapter } from "./primeabgb.ts";
import { vedantAdapter } from "./vedant.ts";
import { vishalperipheralsAdapter } from "./vishalperipherals.ts";

export const V1_ADAPTERS: readonly StoreAdapter[] = [
  vedantAdapter,
  vishalperipheralsAdapter,
  elitehubsAdapter,
  primeabgbAdapter,
  mdcomputersAdapter,
];

export function getAdapterById(id: RetailerId): StoreAdapter | undefined {
  return V1_ADAPTERS.find((a) => a.id === id);
}

export { elitehubsAdapter, parseElitehubsPage } from "./elitehubs.ts";
export { mdcomputersAdapter, parseMdcomputersPage, parseOpenCartPage } from "./mdcomputers.ts";
export { parsePrimeabgbPage, primeabgbAdapter } from "./primeabgb.ts";
export {
  createShopifyAdapter,
  inferShopifyCategory,
  parseShopifyPage,
  type ShopifyAdapterConfig,
  type ShopifyProduct,
  type ShopifyProductsPayload,
  type ShopifyVariant,
} from "./shopify.ts";
export { parseVedantPage, vedantAdapter } from "./vedant.ts";
export { parseVishalperipheralsPage, vishalperipheralsAdapter } from "./vishalperipherals.ts";
