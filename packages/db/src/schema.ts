import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  pgView,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const partCategoryEnum = pgEnum("part_category", [
  "cpu",
  "cpu_cooler",
  "motherboard",
  "memory",
  "storage",
  "gpu",
  "case",
  "psu",
  "ups",
  "monitor",
]);

export const specConfidenceEnum = pgEnum("spec_confidence", [
  "verified",
  "sourced",
  "community",
  "unverified",
]);

export const partStatusEnum = pgEnum("part_status", ["active", "eol", "hidden"]);

export const stockStatusEnum = pgEnum("stock_status", [
  "in_stock",
  "out_of_stock",
  "preorder",
  "unknown",
]);

export const matchMethodEnum = pgEnum("match_method", ["mpn", "override", "fingerprint", "none"]);

export const matchStatusEnum = pgEnum("match_status", [
  "auto",
  "confirmed",
  "pending",
  "rejected",
  "unmatched",
  "excluded",
]);

export const dataSourceEnum = pgEnum("data_source", ["scrape", "seed"]);

export const runStatusEnum = pgEnum("run_status", [
  "running",
  "ok",
  "degraded",
  "failed",
  "blocked",
  "skipped",
]);

export const storePlatformEnum = pgEnum("store_platform", [
  "woocommerce",
  "opencart",
  "shopify",
  "custom",
]);

export const brands = pgTable("brands", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

export const parts = pgTable(
  "parts",
  {
    id: text("id").primaryKey(),
    shortId: integer("short_id").notNull().unique(),
    category: partCategoryEnum("category").notNull(),
    brandId: text("brand_id")
      .notNull()
      .references(() => brands.id),
    name: text("name").notNull(),
    series: text("series"),
    mpns: text("mpns").array().notNull().default(sql`'{}'::text[]`),
    releaseYear: smallint("release_year"),
    specs: jsonb("specs").notNull(),
    specVersion: smallint("spec_version").notNull().default(1),
    specConfidence: specConfidenceEnum("spec_confidence").notNull().default("unverified"),
    specSources: jsonb("spec_sources").notNull().default(sql`'[]'::jsonb`),
    perf: jsonb("perf"),
    imageUrl: text("image_url"),
    status: partStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("parts_category_status_idx").on(table.category, table.status),
    index("parts_mpns_gin").using("gin", table.mpns),
  ],
);

export const retailers = pgTable("retailers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull(),
  platform: storePlatformEnum("platform").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  minDelayMs: integer("min_delay_ms").notNull().default(3000),
  notes: text("notes"),
});

export const listings = pgTable(
  "listings",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    retailerId: text("retailer_id")
      .notNull()
      .references(() => retailers.id),
    retailerSku: text("retailer_sku").notNull(),
    url: text("url").notNull(),
    titleRaw: text("title_raw").notNull(),
    variantLabel: text("variant_label"),
    mpnRaw: text("mpn_raw"),
    categoryHint: partCategoryEnum("category_hint"),
    partId: text("part_id").references(() => parts.id),
    matchMethod: matchMethodEnum("match_method").notNull().default("none"),
    matchStatus: matchStatusEnum("match_status").notNull().default("unmatched"),
    matchScore: real("match_score"),
    priceInr: integer("price_inr"),
    mrpInr: integer("mrp_inr"),
    stock: stockStatusEnum("stock").notNull().default("unknown"),
    priceFlag: text("price_flag"),
    source: dataSourceEnum("source").notNull().default("scrape"),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
    missCount: smallint("miss_count").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
  },
  (table) => [
    unique("listings_retailer_id_retailer_sku_key").on(table.retailerId, table.retailerSku),
    index("listings_part_idx")
      .on(table.partId)
      .where(sql`${table.partId} IS NOT NULL AND ${table.isActive}`),
    index("listings_match_idx").on(table.retailerId, table.matchStatus),
  ],
);

export const priceObservations = pgTable(
  "price_observations",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    listingId: bigint("listing_id", { mode: "number" })
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    priceInr: integer("price_inr").notNull(),
    stock: stockStatusEnum("stock").notNull(),
    validFrom: timestamp("valid_from", { withTimezone: true }).notNull(),
    validTo: timestamp("valid_to", { withTimezone: true }),
    source: dataSourceEnum("source").notNull(),
  },
  (table) => [
    index("price_obs_listing_idx").on(table.listingId, table.validFrom),
    uniqueIndex("price_obs_one_open").on(table.listingId).where(sql`${table.validTo} IS NULL`),
  ],
);

export const partPriceDaily = pgTable(
  "part_price_daily",
  {
    partId: text("part_id")
      .notNull()
      .references(() => parts.id),
    day: date("day").notNull(),
    minPriceInr: integer("min_price_inr"),
    minAnyPriceInr: integer("min_any_price_inr"),
    inStockRetailers: smallint("in_stock_retailers").notNull(),
    source: dataSourceEnum("source").notNull(),
  },
  (table) => [primaryKey({ columns: [table.partId, table.day] })],
);

export const scrapeRuns = pgTable(
  "scrape_runs",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    retailerId: text("retailer_id")
      .notNull()
      .references(() => retailers.id),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    status: runStatusEnum("status").notNull().default("running"),
    pagesFetched: integer("pages_fetched").notNull().default(0),
    listingsParsed: integer("listings_parsed").notNull().default(0),
    listingsMatched: integer("listings_matched").notNull().default(0),
    listingsNew: integer("listings_new").notNull().default(0),
    priceChanges: integer("price_changes").notNull().default(0),
    suspectCount: integer("suspect_count").notNull().default(0),
    parserVersion: text("parser_version").notNull(),
    gitSha: text("git_sha"),
    error: text("error"),
  },
  (table) => [index("scrape_runs_retailer_idx").on(table.retailerId, table.startedAt)],
);

export const sharedBuilds = pgTable("shared_builds", {
  slug: text("slug").primaryKey(),
  build: jsonb("build").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastAccessedAt: timestamp("last_accessed_at", { withTimezone: true }).notNull().defaultNow(),
  hits: integer("hits").notNull().default(0),
});

export const partOffersCurrent = pgView("part_offers_current", {
  partId: text("part_id").notNull(),
  retailerId: text("retailer_id").notNull(),
  priceInr: integer("price_inr").notNull(),
  mrpInr: integer("mrp_inr"),
  stock: stockStatusEnum("stock").notNull(),
  url: text("url").notNull(),
  variantLabel: text("variant_label"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
  source: dataSourceEnum("source").notNull(),
}).existing();
