import type { RetailerId, StoreAdapter } from "../types.ts";
import { computechstoreAdapter } from "./computechstore.ts";
import { elitehubsAdapter } from "./elitehubs.ts";
import {
  gamesncompsAdapter,
  networkitstoreAdapter,
  pcstudioAdapter,
  sclgamingAdapter,
  theitdepotAdapter,
  tlggamingAdapter,
  tpstechAdapter,
  varietyinfotechAdapter,
} from "./india-stores.ts";
import { mdcomputersAdapter } from "./mdcomputers.ts";
import { primeabgbAdapter } from "./primeabgb.ts";
import { vedantAdapter } from "./vedant.ts";
import { vishalperipheralsAdapter } from "./vishalperipherals.ts";

export const V1_ADAPTERS: readonly StoreAdapter[] = [
  // GitHub Actions runner-compatible stores (7)
  vedantAdapter,
  vishalperipheralsAdapter,
  elitehubsAdapter,
  tpstechAdapter,
  networkitstoreAdapter,
  tlggamingAdapter,
  computechstoreAdapter,
  // India-IP / local-runner stores (7)
  primeabgbAdapter,
  mdcomputersAdapter,
  pcstudioAdapter,
  sclgamingAdapter,
  theitdepotAdapter,
  gamesncompsAdapter,
  varietyinfotechAdapter,
];

export function getAdapterById(id: RetailerId): StoreAdapter | undefined {
  return V1_ADAPTERS.find((a) => a.id === id);
}

export { computechstoreAdapter, parseComputechPage } from "./computechstore.ts";
export { elitehubsAdapter, parseElitehubsPage } from "./elitehubs.ts";
export {
  gamesncompsAdapter,
  networkitstoreAdapter,
  pcstudioAdapter,
  sclgamingAdapter,
  theitdepotAdapter,
  tlggamingAdapter,
  tpstechAdapter,
  varietyinfotechAdapter,
} from "./india-stores.ts";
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
export {
  createWooHtmlAdapter,
  createWooStoreAdapter,
  parseWooHtmlPage,
  parseWooStorePage,
  type WooHtmlAdapterConfig,
  type WooStoreAdapterConfig,
  type WooStoreCategorySpec,
} from "./woocommerce.ts";
