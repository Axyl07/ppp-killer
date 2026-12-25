import { appendFileSync } from "node:fs";
import {
  brands,
  listings,
  type PgDb,
  partPriceDaily,
  parts,
  priceObservations,
  scrapeRuns,
} from "@rig/db";
import type { CatalogPart } from "@rig/schema";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { fetch as undiciFetch } from "undici";
import { type AutoCatalogPartCandidate, buildAutoCatalogCandidate } from "./auto-catalog.ts";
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
  autoCatalog?: boolean;
  overrides?: MatchOverridesMap;
  gitSha?: string;
  minFirstRunParsed?: number;
  revalidateUrl?: string;
  revalidateSecret?: string;
  stepSummaryPath?: string;
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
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

  if (parsedList.length < minExpectedParsed || pricedRatio < 0.7) {
    const reason = `Health gate tripped: parsed=${parsedList.length} (min ${minExpectedParsed}), pricedRatio=${(pricedRatio * 100).toFixed(1)}% (min 70%)`;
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
  const autoCatalog = opts.autoCatalog ?? false;
  const autoBrands = new Map<string, string>();
  const autoParts = new Map<string, AutoCatalogPartCandidate>();

  const matchedEntries = parsedList.map((item) => {
    let decision = matcher.match(adapter.id, item);
    if (autoCatalog && (decision.status === "unmatched" || decision.status === "pending")) {
      const candidate = buildAutoCatalogCandidate(item, now);
      if (candidate) {
        autoBrands.set(candidate.brandId, candidate.brandName);
        const prev = autoParts.get(candidate.id);
        if (!prev || (!prev.imageUrl && candidate.imageUrl)) {
          autoParts.set(candidate.id, candidate);
        }
        decision = {
          status: "auto",
          partId: candidate.id,
          score: 0.92,
          stage: "fingerprint",
          reason: `Auto-cataloged (${candidate.id})`,
        };
      }
    }
    return { item, decision };
  });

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

  // Upsert newly discovered brands & auto-catalog parts outside the listings transaction (batched)
  if (autoBrands.size > 0) {
    const brandRows = [...autoBrands.entries()].map(([id, name]) => ({ id, name }));
    for (const batch of chunkArray(brandRows, 200)) {
      await db.insert(brands).values(batch).onConflictDoNothing();
    }
  }

  if (autoParts.size > 0) {
    const partValues = [...autoParts.values()];
    for (const batch of chunkArray(partValues, 100)) {
      await db
        .insert(parts)
        .values(
          batch.map((p) => ({
            id: p.id,
            shortId: sql`nextval('parts_auto_short_id_seq')`,
            category: p.category,
            brandId: p.brandId,
            name: p.name,
            series: null,
            mpns: p.mpns,
            releaseYear: null,
            specs: p.specs,
            specVersion: 1,
            specConfidence: "unverified" as const,
            specSources: p.specSources,
            perf: null,
            imageUrl: p.imageUrl,
            status: "active" as const,
          })),
        )
        .onConflictDoUpdate({
          target: parts.id,
          set: {
            imageUrl: sql`COALESCE(${parts.imageUrl}, excluded.image_url)`,
            updatedAt: now,
          },
        });
    }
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

    // Preload all open observations for this retailer in 1 query
    const openObsRows = await tx
      .select({
        id: priceObservations.id,
        listingId: priceObservations.listingId,
        priceInr: priceObservations.priceInr,
        stock: priceObservations.stock,
      })
      .from(priceObservations)
      .innerJoin(listings, eq(priceObservations.listingId, listings.id))
      .where(and(eq(listings.retailerId, adapter.id), isNull(priceObservations.validTo)));
    const openObsByListingId = new Map(openObsRows.map((o) => [o.listingId, o]));

    const toTouchIds: number[] = [];
    const obsToCloseIds: number[] = [];
    const obsToInsert: Array<{
      listingId: number;
      priceInr: number;
      stock: RawListing["stock"];
      validFrom: Date;
      validTo: null;
      source: "scrape";
    }> = [];
    const newListingsQueue: Array<{
      item: RawListing;
      decision: MatchDecision;
      incomingPrice: number | null;
    }> = [];

    for (const { item, decision } of matchedEntries) {
      seenSkus.add(item.retailerSku);

      if (decision.status === "unmatched" || decision.status === "excluded") {
        continue;
      }

      const existing = existingBySku.get(item.retailerSku);
      const incomingPrice = item.priceInr ?? null;
      const isMatched =
        (decision.status === "auto" || decision.status === "confirmed") && decision.partId !== null;

      if (existing) {
        const listingId = existing.id;
        let priceFlag: string | null = null;
        const curObs = openObsByListingId.get(listingId);
        const openPrice = curObs?.priceInr ?? null;

        if (incomingPrice !== null && openPrice !== null && openPrice > 0) {
          const deltaRatio = Math.abs(incomingPrice - openPrice) / openPrice;
          if (deltaRatio > SUSPECT_DELTA_RATIO) {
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

        const unchanged =
          existing.priceInr === incomingPrice &&
          existing.mrpInr === (item.mrpInr ?? null) &&
          existing.stock === item.stock &&
          existing.partId === decision.partId &&
          existing.matchStatus === decision.status &&
          existing.priceFlag === priceFlag &&
          existing.isActive === true &&
          existing.missCount === 0;

        if (unchanged) {
          toTouchIds.push(listingId);
        } else {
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
        }

        if (isMatched && priceFlag === null && incomingPrice !== null) {
          affectedPartIds.add(decision.partId as string);
          if (!curObs || curObs.priceInr !== incomingPrice || curObs.stock !== item.stock) {
            if (curObs) obsToCloseIds.push(curObs.id);
            obsToInsert.push({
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
        newListingsQueue.push({ item, decision, incomingPrice });
      }
    }

    // Batch-touch unchanged listings
    for (const idBatch of chunkArray(toTouchIds, 200)) {
      await tx.update(listings).set({ lastSeenAt: now }).where(inArray(listings.id, idBatch));
    }

    // Batch-insert new listings
    for (const batch of chunkArray(newListingsQueue, 100)) {
      const inserted = await tx
        .insert(listings)
        .values(
          batch.map(({ item, decision, incomingPrice }) => ({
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
            source: "scrape" as const,
          })),
        )
        .returning({ id: listings.id, retailerSku: listings.retailerSku });

      const idBySku = new Map(inserted.map((r) => [r.retailerSku, r.id]));
      for (const { item, decision, incomingPrice } of batch) {
        const listingId = idBySku.get(item.retailerSku);
        const isMatched =
          (decision.status === "auto" || decision.status === "confirmed") &&
          decision.partId !== null;
        if (listingId !== undefined && isMatched && incomingPrice !== null) {
          affectedPartIds.add(decision.partId as string);
          obsToInsert.push({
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

    // Batch-close old observations & insert new change-point observations
    for (const idBatch of chunkArray(obsToCloseIds, 200)) {
      await tx
        .update(priceObservations)
        .set({ validTo: now })
        .where(inArray(priceObservations.id, idBatch));
    }
    for (const obsBatch of chunkArray(obsToInsert, 200)) {
      await tx.insert(priceObservations).values(obsBatch);
    }

    // Increment miss_count for previously active scrape listings not seen in this run; deactivate at 3
    for (const prev of existingRows) {
      if (!prev.isActive || seenSkus.has(prev.retailerSku)) continue;
      if (prev.matchStatus === "unmatched" || prev.matchStatus === "excluded") continue;
      const nextMiss = prev.missCount + 1;
      const stillActive = nextMiss < 3;
      if (!stillActive) deactivatedCount += 1;
      await tx
        .update(listings)
        .set({ missCount: nextMiss, isActive: stillActive })
        .where(eq(listings.id, prev.id));
    }
  });

  // Batched SQL rollup for today's IST part_price_daily (zero N+1 loops, zero deadlocks)
  const istDay = toIstDateString(now);
  for (const partBatch of chunkArray([...affectedPartIds].sort(), 200)) {
    const activeRows = await db
      .select({
        partId: listings.partId,
        priceInr: listings.priceInr,
        stock: listings.stock,
        retailerId: listings.retailerId,
      })
      .from(listings)
      .where(
        and(
          inArray(listings.partId, partBatch),
          eq(listings.isActive, true),
          eq(listings.source, "scrape"),
          isNull(listings.priceFlag),
        ),
      );

    const agg = new Map<
      string,
      { minInStock: number | null; minAny: number | null; stores: Set<string> }
    >();
    for (const row of activeRows) {
      if (!row.partId || row.priceInr === null) continue;
      let entry = agg.get(row.partId);
      if (!entry) {
        entry = { minInStock: null, minAny: null, stores: new Set() };
        agg.set(row.partId, entry);
      }
      if (entry.minAny === null || row.priceInr < entry.minAny) entry.minAny = row.priceInr;
      if (row.stock === "in_stock") {
        entry.stores.add(row.retailerId);
        if (entry.minInStock === null || row.priceInr < entry.minInStock) {
          entry.minInStock = row.priceInr;
        }
      }
    }

    const rollupRows = [...agg.entries()]
      .filter(([, v]) => v.minAny !== null)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([partId, v]) => ({
        partId,
        day: istDay,
        minPriceInr: v.minInStock,
        minAnyPriceInr: v.minAny as number,
        inStockRetailers: v.stores.size,
        source: "scrape" as const,
      }));

    if (rollupRows.length > 0) {
      await db
        .insert(partPriceDaily)
        .values(rollupRows)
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
    await db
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
