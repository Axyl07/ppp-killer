import { getDb, retailers, scrapeRuns } from "@rig/db";
import { asc, desc, sql } from "drizzle-orm";
import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { formatISTDateTime, getNow } from "@/lib/now";
import staticRetailers from "../../../../data/retailers.json";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Retailer Sync Status",
  description:
    "Live sync telemetry, IST timestamps, and match coverage for Indian PC hardware retailers.",
};

interface StoreStatusRow {
  id: string;
  name: string;
  platform: string;
  enabled: boolean;
  notes: string | null;
  lastRun: {
    status: string;
    startedAt: Date;
    listingsParsed: number;
    listingsMatched: number;
    error: string | null;
  } | null;
}

const FRESH_HOURS = 36;

async function queryRetailerStatus(): Promise<{
  rows: StoreStatusRow[];
  source: "db" | "fallback";
}> {
  try {
    const db = getDb();
    const [dbRows, runRows] = await Promise.all([
      db.select().from(retailers).orderBy(asc(retailers.id)),
      db
        .selectDistinctOn([scrapeRuns.retailerId], {
          retailerId: scrapeRuns.retailerId,
          status: scrapeRuns.status,
          startedAt: scrapeRuns.startedAt,
          listingsParsed: scrapeRuns.listingsParsed,
          listingsMatched: scrapeRuns.listingsMatched,
          error: scrapeRuns.error,
        })
        .from(scrapeRuns)
        .orderBy(scrapeRuns.retailerId, desc(scrapeRuns.startedAt)),
    ]);

    if (dbRows.length > 0) {
      const latestByRetailer = new Map(runRows.map((run) => [run.retailerId, run]));

      return {
        source: "db",
        rows: dbRows.map((r) => {
          const last = latestByRetailer.get(r.id);
          return {
            id: r.id,
            name: r.name,
            platform: r.platform,
            enabled: r.enabled,
            notes: r.notes,
            lastRun: last
              ? {
                  status: last.status,
                  startedAt: last.startedAt,
                  listingsParsed: last.listingsParsed,
                  listingsMatched: last.listingsMatched,
                  error: last.error,
                }
              : null,
          };
        }),
      };
    }
  } catch {
    // Fallback to static retailers.json when DB is unavailable
  }

  return {
    source: "fallback",
    rows: staticRetailers.map((r) => ({
      id: r.id,
      name: r.name,
      platform: r.platform,
      enabled: r.enabled,
      notes: r.notes ?? null,
      lastRun: null,
    })),
  };
}

async function loadRetailerStatus(): Promise<{
  rows: StoreStatusRow[];
  source: "db" | "fallback";
}> {
  if (process.env.APP_NOW) {
    return queryRetailerStatus();
  }
  const clockKey = process.env.APP_NOW ?? "live";
  void sql;
  try {
    const cached = unstable_cache(() => queryRetailerStatus(), ["rig-retailer-status", clockKey], {
      tags: ["prices", "status"],
      revalidate: 120,
    });
    const res = await cached();
    return {
      source: res.source,
      rows: res.rows.map((r) => ({
        ...r,
        lastRun: r.lastRun ? { ...r.lastRun, startedAt: new Date(r.lastRun.startedAt) } : null,
      })),
    };
  } catch {
    return queryRetailerStatus();
  }
}

function statusPillClass(status: string, isStale: boolean): string {
  if (status === "ok" && !isStale) {
    return "bg-[var(--status-ok-bg)] text-[var(--status-ok)]";
  }
  if (status === "ok" && isStale) {
    return "bg-[var(--status-warn-bg)] text-[var(--status-warn)]";
  }
  if (status === "degraded" || status === "running") {
    return "bg-[var(--status-warn-bg)] text-[var(--status-warn)]";
  }
  if (status === "blocked" || status === "failed") {
    return "bg-[var(--status-err-bg)] text-[var(--status-err)]";
  }
  return "bg-[var(--surface-elevated)] text-[var(--muted)]";
}

export default async function StatusPage() {
  const { rows, source } = await loadRetailerStatus();
  const now = getNow();
  const checkedAt = formatISTDateTime(now);

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border)] pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
          Retailer Sync Status
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Polite scheduled scrapers run via GitHub Actions (never on page requests). Checked at{" "}
          <span className="font-mono-spec text-[var(--text)]">{checkedAt}</span> · source:{" "}
          <span className="font-mono-spec">{source}</span>.
        </p>
      </div>

      <section
        data-layout-check
        aria-label="Retailer sync status"
        className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="hidden grid-cols-[minmax(0,1.2fr)_110px_130px_170px_minmax(0,1fr)] border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] uppercase tracking-wider text-[var(--muted)] sm:grid sm:gap-3">
          <span>Store</span>
          <span>Platform</span>
          <span>Run Status</span>
          <span>Last Sync (IST)</span>
          <span>Coverage</span>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {rows.map((store) => {
            const run = store.lastRun;
            const ageHours = run ? (now.getTime() - run.startedAt.getTime()) / 3_600_000 : null;
            const isStale = ageHours !== null && ageHours > FRESH_HOURS;
            const matchPct =
              run && run.listingsParsed > 0
                ? Math.round((run.listingsMatched / run.listingsParsed) * 100)
                : 0;

            const statusLabel = run
              ? run.status === "ok" && isStale
                ? "stale"
                : run.status
              : store.enabled
                ? "Enabled"
                : "Deferred";

            return (
              <div
                key={store.id}
                data-testid={`status-row-${store.id}`}
                className="grid grid-cols-1 gap-1.5 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1.2fr)_110px_130px_170px_minmax(0,1fr)] sm:items-center sm:gap-3"
              >
                <div className="font-medium text-[var(--text)]">{store.name}</div>
                <div className="font-mono-spec text-xs text-[var(--muted)]">{store.platform}</div>
                <div>
                  <span
                    data-testid={`status-badge-${store.id}`}
                    className={`inline-block whitespace-nowrap rounded px-2 py-0.5 font-mono-spec text-xs ${
                      run
                        ? statusPillClass(run.status, isStale)
                        : store.enabled
                          ? "bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
                          : "bg-[var(--surface-elevated)] text-[var(--muted)]"
                    }`}
                  >
                    {statusLabel}
                  </span>
                </div>
                <div className="font-mono-spec text-xs text-[var(--muted)]">
                  {run ? formatISTDateTime(run.startedAt) : "Pending initial run"}
                </div>
                <div className="font-mono-spec text-xs text-[var(--muted)] tabular-nums">
                  {run
                    ? `${run.listingsParsed} parsed · ${run.listingsMatched} matched (${matchPct}%)`
                    : store.enabled
                      ? "Scheduled every 6 hours (4× daily)"
                      : "Deferred (throttled / v1.1)"}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
