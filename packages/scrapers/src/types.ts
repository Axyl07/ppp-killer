import { PART_CATEGORIES, type PartCategory } from "@rig/schema";
import { z } from "zod";
import type { PoliteHttp } from "./polite-http.ts";

export type RetailerId = string;

export type StorePlatform = "woocommerce" | "opencart" | "shopify" | "custom";
export type StockStatus = "in_stock" | "out_of_stock" | "preorder" | "unknown";
export type MatchStatus = "auto" | "confirmed" | "pending" | "rejected" | "unmatched" | "excluded";

export const RawListingSchema = z.object({
  retailerSku: z.string().min(1).max(160),
  url: z.string().url(),
  title: z.string().min(2).max(400),
  mpn: z.string().min(2).max(120).optional(),
  priceInr: z.number().int().positive().optional(),
  mrpInr: z.number().int().positive().optional(),
  stock: z.enum(["in_stock", "out_of_stock", "preorder", "unknown"]),
  variantLabel: z.string().max(120).optional(),
  imageUrl: z.string().url().max(600).optional(),
  categoryHint: z.enum(PART_CATEGORIES),
});

export type RawListing = z.infer<typeof RawListingSchema>;

export interface RawPage {
  url: string;
  category: PartCategory;
  pageNumber: number;
  contentType: "json" | "html";
  body: string;
  headers: Record<string, string>;
}

export interface StoreCategoryRoute {
  category: PartCategory;
  url: string;
  fixtureFiles?: string[];
}

export interface StoreAdapter {
  id: RetailerId;
  name: string;
  baseUrl: string;
  platform: StorePlatform;
  parserVersion: string;
  source: "json-api" | "json-ld" | "html";
  minDelayMs: number;
  categories: StoreCategoryRoute[];
  listPages(category: StoreCategoryRoute, http: PoliteHttp): AsyncIterable<RawPage>;
  parse(page: RawPage): RawListing[];
}

export class BlockedError extends Error {
  readonly statusCode: number;
  readonly url: string;
  constructor(message: string, statusCode: number, url: string) {
    super(message);
    this.name = "BlockedError";
    this.statusCode = statusCode;
    this.url = url;
  }
}

export class RobotsDisallowedError extends Error {
  readonly url: string;
  constructor(url: string) {
    super(`Disallowed by robots.txt: ${url}`);
    this.name = "RobotsDisallowedError";
    this.url = url;
  }
}

export interface MatchDecision {
  status: MatchStatus;
  partId: string | null;
  score: number;
  stage: "exclude" | "override" | "mpn" | "fingerprint" | "none";
  reason: string;
}

export type MatchOverridesMap = Record<string, string>;

export interface IngestStoreResult {
  retailerId: RetailerId;
  runId: number | null;
  status: "ok" | "degraded" | "blocked" | "failed";
  pagesFetched: number;
  listingsParsed: number;
  listingsMatched: number;
  listingsNew: number;
  priceChanges: number;
  suspectCount: number;
  deactivatedCount: number;
  unmatchedTitles: string[];
  error?: string;
}
