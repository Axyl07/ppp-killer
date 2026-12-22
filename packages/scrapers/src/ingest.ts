import { appendFileSync } from "node:fs";
import { listings, type PgDb, partPriceDaily, priceObservations, scrapeRuns } from "@rig/db";
import type { CatalogPart } from "@rig/schema";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { fetch as undiciFetch } from "undici";
import { CatalogMatcher } from "./matcher.ts";
import type { PoliteHttp } from "./polite-http.ts";
import {
  BlockedError,
  type IngestStoreResult,
  type MatchDecision,
  type MatchOverridesMap,
  type RawListing,
  RawListingSchema,
  type RetailerId,
  type StoreAdapter,
} from "./types.ts";

function toMatchMethod(stage: MatchDecision["stage"]): "mpn" | "override" | "fingerprint" | "none" {
  if (stage === "mpn" || stage === "override" || stage === "fingerprint") return stage;
  return "none";
}

const MIN_PRICE_INR = 100;
const MAX_PRICE_INR = 1_000_000;
const SUSPECT_DELTA_RATIO = 0.6;
const MIN_FIRST_RUN_PARSED = 20;

export interface IngestOptions {
  now?: Date;
  dryRun?: boolean;
  overrides?: MatchOverridesMap;
  gitSha?: string;
  minFirstRunParsed?: number;
  revalidateUrl?: string;
  revalidateSecret?: string;
  stepSummaryPath?: string;
}

function toIstDateString(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export async function ingestStoreRun(
  db: PgDb,
  adapter: StoreAdapter,
  catalog: readonly CatalogPart[],
  http: PoliteHttp,
  opts: IngestOptions = {},
): Promise<IngestStoreResult> {
  const now = opts.now ?? new Date();
  const dryRun = opts.dryRun ?? false;
  const matcher = new CatalogMatcher(catalog, opts.overrides ?? {});
  const minFirstRun = opts.minFirstRunParsed ?? MIN_FIRST_RUN_PARSED;

  let runId: number | null = null;
  if (!dryRun) {
    const inserted = await db
      .insert(scrapeRuns)
      .values({
        retailerId: adapter.id,
        startedAt: now,
        status: "running",
        parserVersion: adapter.parserVersion,
        gitSha: opts.gitSha ?? process.env.GITHUB_SHA ?? null,
      })
      .returning({ id: scrapeRuns.id });
    runId = inserted[0]?.id ?? null;
  }

  let pagesFetched = 0;
  const parsedMap = new Map<string, RawListing>();

  try {
    for (const route of adapter.categories) {
      for await (const page of adapter.listPages(route, http)) {
        pagesFetched += 1;
        const rawItems = adapter.parse(page);
        for (const candidate of rawItems) {
          const valid = RawListingSchema.safeParse(candidate);
          if (!valid.success) continue;
          const item = valid.data;
          // Price bounds guard on ingest
          const cleanPrice =
            item.priceInr !== undefined &&
            item.priceInr >= MIN_PRICE_INR &&
            item.priceInr <= MAX_PRICE_INR
              ? item.priceInr
              : undefined;
          const cleanMrp =
            item.mrpInr !== undefined &&
            item.mrpInr >= MIN_PRICE_INR &&
            item.mrpInr <= MAX_PRICE_INR
              ? item.mrpInr
              : undefined;
          parsedMap.set(item.retailerSku, {
            ...item,
            ...(cleanPrice !== undefined ? { priceInr: cleanPrice } : { priceInr: undefined }),
            ...(cleanMrp !== undefined ? { mrpInr: cleanMrp } : { mrpInr: undefined }),
          });
        }
      }
    }
  } catch (err) {
    const isBlocked = err instanceof BlockedError;
    const status = isBlocked ? "blocked" : "failed";
    const errMsg = err instanceof Error ? err.message : String(err);
    if (!dryRun && runId !== null) {
      await db
        .update(scrapeRuns)
        .set({
          finishedAt: new Date(now.getTime() + 1000),
          status,
          pagesFetched,
          error: errMsg,
        })
        .where(eq(scrapeRuns.id, runId));
    }
    return {
      retailerId: adapter.id,
      runId,
      status,
      pagesFetched,
      listingsParsed: parsedMap.size,
      listingsMatched: 0,
      listingsNew: 0,
      priceChanges: 0,
      suspectCount: 0,
      deactivatedCount: 0,
      unmatchedTitles: [],
      error: errMsg,
    };
  }

  const parsedList = [...parsedMap.values()];
  const pricedCount = parsedList.filter((l) => l.priceInr !== undefined).length;
  const pricedRatio = parsedList.length > 0 ? pricedCount / parsedList.length : 0;

  // Health gate against median of last 5 ok runs (or minFirstRun on initial run)
  let minExpectedParsed = minFirstRun;
  if (!dryRun) {
    const recentOk = await db
      .select({ listingsParsed: scrapeRuns.listingsParsed })
      .from(scrapeRuns)
      .where(and(eq(scrapeRuns.retailerId, adapter.id), eq(scrapeRuns.status, "ok")))
      .orderBy(desc(scrapeRuns.startedAt))
      .limit(5);
    if (recentOk.length > 0) {
      const med = median(recentOk.map((r) => r.listingsParsed));
      minExpectedParsed = Math.max(1, Math.ceil(med * 0.5));
    }
  }

  if (parsedList.length < minExpectedParsed || pricedRatio < 0.9) {
    const reason = `Health gate tripped: parsed=${parsedList.length} (min ${minExpectedParsed}), pricedRatio=${(pricedRatio * 100).toFixed(1)}% (min 90%)`;
    if (!dryRun && runId !== null) {
      await db
        .update(scrapeRuns)
        .set({
          finishedAt: new Date(now.getTime() + 1000),
          status: "degraded",
          pagesFetched,
          listingsParsed: parsedList.length,
          error: reason,
        })
        .where(eq(scrapeRuns.id, runId));
    }
    return {
      retailerId: adapter.id,
      runId,
      status: "degraded",
      pagesFetched,
      listingsParsed: parsedList.length,
      listingsMatched: 0,
      listingsNew: 0,
      priceChanges: 0,
      suspectCount: 0,
      deactivatedCount: 0,
      unmatchedTitles: [],
      error: reason,
    };
  }

  // Run matcher on all parsed listings
  const matchedEntries = parsedList.map((item) => ({
    item,
    decision: matcher.match(adapter.id, item),
  }));

  const unmatchedTitles = matchedEntries
    .filter((e) => e.decision.status === "unmatched" || e.decision.status === "pending")
    .map((e) => e.item.title)
    .slice(0, 20);

  const listingsMatched = matchedEntries.filter(
    (e) => e.decision.status === "auto" || e.decision.status === "confirmed",
  ).length;

  if (dryRun) {
    return {
      retailerId: adapter.id,
      runId: null,
      status: "ok",
      pagesFetched,
      listingsParsed: parsedList.length,
      listingsMatched,
      listingsNew: parsedList.length,
      priceChanges: 0,
      suspectCount: 0,
      deactivatedCount: 0,
      unmatchedTitles,
    };
  }

  let listingsNew = 0;
  let priceChanges = 0;
  let suspectCount = 0;
  let deactivatedCount = 0;
  const affectedPartIds = new Set<string>();

  await db.transaction(async (tx) => {
    const existingRows = await tx
      .select()
      .from(listings)
      .where(and(eq(listings.retailerId, adapter.id), eq(listings.source, "scrape")));

    const existingBySku = new Map(existingRows.map((r) => [r.retailerSku, r]));
    const seenSkus = new Set<string>();

    for (const { item, decision } of matchedEntries) {
      seenSkus.add(item.retailerSku);

      // Skip persisting unmatched/excluded listings to prevent DB bloat & remote round-trip stalls
      if (decision.status === "unmatched" || decision.status === "excluded") {
        continue;
      }

      const existing = existingBySku.get(item.retailerSku);

      let listingId: number;
      let priceFlag: string | null = null;
      const incomingPrice = item.priceInr ?? null;

      if (existing) {
        listingId = existing.id;

        // Check open price observation for >60% suspect delta
        const openObs = await tx
          .select()
          .from(priceObservations)
          .where(and(eq(priceObservations.listingId, listingId), isNull(priceObservations.validTo)))
          .limit(1);

        const openPrice = openObs[0]?.priceInr ?? null;
        if (incomingPrice !== null && openPrice !== null && openPrice > 0) {
          const deltaRatio = Math.abs(incomingPrice - openPrice) / openPrice;
          if (deltaRatio > SUSPECT_DELTA_RATIO) {
            // If previous run already flagged a suspect price at roughly the same new price, confirm it!
            const prevSuspect = existing.priceFlag === "suspect" ? existing.priceInr : null;
            const confirmsPrevSuspect =
              prevSuspect !== null &&
              prevSuspect > 0 &&
              Math.abs(incomingPrice - prevSuspect) / prevSuspect <= 0.1;

            if (!confirmsPrevSuspect) {
              priceFlag = "suspect";
              suspectCount += 1;
            }
          }
        }

        await tx
          .update(listings)
          .set({
            url: item.url,
            titleRaw: item.title,
            mpnRaw: item.mpn ?? null,
            variantLabel: item.variantLabel ?? null,
            partId: decision.partId,
            matchMethod: toMatchMethod(decision.stage),
            matchStatus: decision.status,
            matchScore: decision.score,
            priceInr: incomingPrice,
            mrpInr: item.mrpInr ?? null,
            stock: item.stock,
            priceFlag,
            lastSeenAt: now,
            missCount: 0,
            isActive: true,
          })
          .where(eq(listings.id, listingId));

        // Change-point observation update for matched non-suspect offers
        const isMatched =
          (decision.status === "auto" || decision.status === "confirmed") &&
          decision.partId !== null;
        if (isMatched && priceFlag === null && incomingPrice !== null) {
          affectedPartIds.add(decision.partId as string);
          const cur = openObs[0];
          if (!cur || cur.priceInr !== incomingPrice || cur.stock !== item.stock) {
            if (cur) {
              await tx
                .update(priceObservations)
                .set({ validTo: now })
                .where(eq(priceObservations.id, cur.id));
            }
            await tx.insert(priceObservations).values({
              listingId,
              priceInr: incomingPrice,
              stock: item.stock,
              validFrom: now,
              validTo: null,
              source: "scrape",
            });
            priceChanges += 1;
          }
        }
      } else {
        listingsNew += 1;
        const inserted = await tx
          .insert(listings)
          .values({
            retailerId: adapter.id,
            retailerSku: item.retailerSku,
            url: item.url,
            titleRaw: item.title,
            mpnRaw: item.mpn ?? null,
            variantLabel: item.variantLabel ?? null,
            categoryHint: item.categoryHint,
            partId: decision.partId,
            matchMethod: toMatchMethod(decision.stage),
            matchStatus: decision.status,
            matchScore: decision.score,
            priceInr: incomingPrice,
            mrpInr: item.mrpInr ?? null,
            stock: item.stock,
            priceFlag: null,
            firstSeenAt: now,
            lastSeenAt: now,
            missCount: 0,
            isActive: true,
            source: "scrape",
          })
          .returning({ id: listings.id });

        listingId = inserted[0]?.id as number;
        const isMatched =
          (decision.status === "auto" || decision.status === "confirmed") &&
          decision.partId !== null;
        if (isMatched && incomingPrice !== null) {
          affectedPartIds.add(decision.partId as string);
          await tx.insert(priceObservations).values({
            listingId,
            priceInr: incomingPrice,
            stock: item.stock,
            validFrom: now,
            validTo: null,
            source: "scrape",
          });
          priceChanges += 1;
        }
      }
    }

    // Increment miss_count for previously active scrape listings not seen in this run; deactivate at 3
    for (const prev of existingRows) {
      if (!prev.isActive || seenSkus.has(prev.retailerSku)) continue;
      const nextMiss = prev.missCount + 1;
      const stillActive = nextMiss < 3;
      if (!stillActive) deactivatedCount += 1;
      await tx
        .update(listings)
        .set({ missCount: nextMiss, isActive: stillActive })
        .where(eq(listings.id, prev.id));
    }

    // Recompute today's IST daily rollup for affected parts
    const istDay = toIstDateString(now);
    for (const partId of affectedPartIds) {
      const partActiveRows = await tx
        .select({
          priceInr: listings.priceInr,
          stock: listings.stock,
          retailerId: listings.retailerId,
        })
        .from(listings)
        .where(
          and(
            eq(listings.partId, partId),
            eq(listings.isActive, true),
            eq(listings.source, "scrape"),
            isNull(listings.priceFlag),
          ),
        );

      let minInStock: number | null = null;
      let minAny: number | null = null;
      const inStockStores = new Set<string>();

      for (const row of partActiveRows) {
        if (row.priceInr === null) continue;
        if (minAny === null || row.priceInr < minAny) minAny = row.priceInr;
        if (row.stock === "in_stock") {
          inStockStores.add(row.retailerId);
          if (minInStock === null || row.priceInr < minInStock) minInStock = row.priceInr;
        }
      }

      if (minAny !== null) {
        await tx
          .insert(partPriceDaily)
          .values({
            partId,
            day: istDay,
            minPriceInr: minInStock,
            minAnyPriceInr: minAny,
            inStockRetailers: inStockStores.size,
            source: "scrape",
          })
          .onConflictDoUpdate({
            target: [partPriceDaily.partId, partPriceDaily.day],
            set: {
              minPriceInr: sql`excluded.min_price_inr`,
              minAnyPriceInr: sql`excluded.min_any_price_inr`,
              inStockRetailers: sql`excluded.in_stock_retailers`,
              source: sql`excluded.source`,
            },
          });
      }
    }

    if (runId !== null) {
      await tx
        .update(scrapeRuns)
        .set({
          finishedAt: new Date(now.getTime() + 1000),
          status: "ok",
          pagesFetched,
          listingsParsed: parsedList.length,
          listingsMatched,
          listingsNew,
          priceChanges,
          suspectCount,
        })
        .where(eq(scrapeRuns.id, runId));
    }
  });

  return {
    retailerId: adapter.id,
    runId,
    status: "ok",
    pagesFetched,
    listingsParsed: parsedList.length,
    listingsMatched,
    listingsNew,
    priceChanges,
    suspectCount,
    deactivatedCount,
    unmatchedTitles,
  };
}

export async function runAllAdapters(
  db: PgDb,
  adapters: readonly StoreAdapter[],
  catalog: readonly CatalogPart[],
  httpFactory: (adapter: StoreAdapter) => PoliteHttp,
  opts: IngestOptions = {},
): Promise<IngestStoreResult[]> {
  const results: IngestStoreResult[] = [];

  for (const adapter of adapters) {
    try {
      const http = httpFactory(adapter);
      const res = await ingestStoreRun(db, adapter, catalog, http, opts);
      results.push(res);
    } catch (err) {
      // One adapter failing catastrophically never stops the next adapter
      results.push({
        retailerId: adapter.id,
        runId: null,
        status: "failed",
        pagesFetched: 0,
        listingsParsed: 0,
        listingsMatched: 0,
        listingsNew: 0,
        priceChanges: 0,
        suspectCount: 0,
        deactivatedCount: 0,
        unmatchedTitles: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Trigger Next.js cache revalidation if configured and at least one run succeeded
  const anyOk = results.some((r) => r.status === "ok" && !opts.dryRun);
  if (anyOk && opts.revalidateUrl && opts.revalidateSecret) {
    try {
      await undiciFetch(`${opts.revalidateUrl.replace(/\/$/, "")}/api/revalidate`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${opts.revalidateSecret}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ tags: ["catalog", "prices", "status"] }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      // Non-fatal: DB ingest already committed
    }
  }

  if (opts.stepSummaryPath) {
    const lines = [
      "## RigCraft IN Scrape Run Summary",
      "",
      "| Store | Status | Pages | Parsed | Matched | New | Price Δ | Suspect |",
      "| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |",
      ...results.map(
        (r) =>
          `| ${r.retailerId} | ${r.status} | ${r.pagesFetched} | ${r.listingsParsed} | ${r.listingsMatched} | ${r.listingsNew} | ${r.priceChanges} | ${r.suspectCount} |`,
      ),
      "",
    ];
    for (const r of results) {
      if (r.unmatchedTitles.length > 0) {
        lines.push(`### Top unmatched (${r.retailerId})`);
        for (const title of r.unmatchedTitles.slice(0, 20)) {
          lines.push(`- ${title}`);
        }
        lines.push("");
      }
    }
    appendFileSync(opts.stepSummaryPath, `${lines.join("\n")}\n`, "utf8");
  }

  return results;
}

export function formatDryRunSummary(results: readonly IngestStoreResult[]): string {
  const lines: string[] = [];
  for (const r of results) {
    const pct =
      r.listingsParsed > 0 ? ((r.listingsMatched / r.listingsParsed) * 100).toFixed(1) : "0.0";
    lines.push(
      `[${r.retailerId as RetailerId}] status=${r.status} pages=${r.pagesFetched} parsed=${r.listingsParsed} matched=${r.listingsMatched} (${pct}%) changes=${r.priceChanges} suspect=${r.suspectCount}${r.error ? ` error="${r.error}"` : ""}`,
    );
  }
  return lines.join("\n");
}
