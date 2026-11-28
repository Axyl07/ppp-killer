import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getDb, retailers } from "@rig/db";
import { formatISTDateTime, getNow } from "@/lib/now";

export const dynamic = "force-dynamic";

interface StoreStatusRow {
  id: string;
  name: string;
  platform: string;
  enabled: boolean;
  notes: string | null;
}

async function loadRetailers(): Promise<{ rows: StoreStatusRow[]; source: "db" | "fallback" }> {
  try {
    const db = getDb();
    const dbRows = await db.select().from(retailers);
    if (dbRows.length > 0) {
      return {
        source: "db",
        rows: dbRows.map((r) => ({
          id: r.id,
          name: r.name,
          platform: r.platform,
          enabled: r.enabled,
          notes: r.notes,
        })),
      };
    }
  } catch {
    // Fallback to static retailers.json when DB is not seeded yet
  }

  const raw = readFileSync(join(process.cwd(), "../../data/retailers.json"), "utf8");
  const parsed = JSON.parse(raw) as Array<{
    id: string;
    name: string;
    platform: string;
    enabled: boolean;
    notes?: string;
  }>;
  return {
    source: "fallback",
    rows: parsed.map((r) => ({
      id: r.id,
      name: r.name,
      platform: r.platform,
      enabled: r.enabled,
      notes: r.notes ?? null,
    })),
  };
}

export default async function StatusPage() {
  const { rows, source } = await loadRetailers();
  const checkedAt = formatISTDateTime(getNow());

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
        <div className="hidden grid-cols-[minmax(0,1.4fr)_120px_130px_minmax(0,1fr)] border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] uppercase tracking-wider text-[var(--muted)] sm:grid sm:gap-3">
          <span>Store</span>
          <span>Platform</span>
          <span>v1 Status</span>
          <span>Last Sync</span>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {rows.map((store) => (
            <div
              key={store.id}
              className="grid grid-cols-1 gap-1.5 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1.4fr)_120px_130px_minmax(0,1fr)] sm:items-center sm:gap-3"
            >
              <div className="font-medium text-[var(--text)]">{store.name}</div>
              <div className="font-mono-spec text-xs text-[var(--muted)]">{store.platform}</div>
              <div>
                {store.enabled ? (
                  <span className="inline-block whitespace-nowrap rounded bg-[var(--status-ok-bg)] px-2 py-0.5 font-mono-spec text-xs text-[var(--status-ok)]">
                    Enabled (M4)
                  </span>
                ) : (
                  <span className="inline-block whitespace-nowrap rounded bg-[var(--surface-elevated)] px-2 py-0.5 font-mono-spec text-xs text-[var(--muted)]">
                    Deferred
                  </span>
                )}
              </div>
              <div className="font-mono-spec text-xs text-[var(--muted)]">Pending initial run</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
