import { APP_NAME, CATEGORY_LABELS, formatINR } from "@rig/schema";
import { ArrowRight, Compass, Cpu, Layers, TrendingDown } from "lucide-react";
import Link from "next/link";
import { getRecentRealPriceDrops } from "@/lib/drops-server";
import { formatISTDateTime, getNow } from "@/lib/now";

export const dynamic = "force-dynamic";

const ENTRY_CARDS = [
  {
    href: "/build",
    title: "Start a Build",
    description:
      "Pick core components, verify millimeter clearances and power headroom, and size an Indian UPS.",
    cta: "Open builder",
    icon: Cpu,
  },
  {
    href: "/recommend",
    title: "Recommend a Build",
    description:
      "Deterministic budget and workload solver against in-stock Indian pricing with clear tradeoffs.",
    cta: "Launch recommender",
    icon: Compass,
  },
  {
    href: "/builds",
    title: "Featured India Builds",
    description:
      "Curated reference rigs from ₹50,000 to ₹2,00,000 for gaming and creator workloads.",
    cta: "Browse guides",
    icon: Layers,
  },
] as const;

export default async function HomePage() {
  const stampedAt = formatISTDateTime(getNow());
  const drops = await getRecentRealPriceDrops(4);

  return (
    <div className="space-y-8">
      <section className="space-y-2 border-b border-[var(--border)] pb-6">
        <p className="font-mono-spec text-xs uppercase tracking-wider text-[var(--accent)]">
          Indian PC Hardware Studio
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)] sm:text-3xl">
          {APP_NAME}
        </h1>
        <p className="max-w-2xl text-sm text-[var(--text-secondary)] sm:text-base">
          Spec-backed physical and electrical compatibility checking paired with Indian INR store
          pricing, real-watt UPS sizing, and clean build exports.
        </p>
      </section>

      <section aria-label="Entry points" className="grid gap-4 md:grid-cols-3">
        {ENTRY_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              prefetch={true}
              data-layout-check
              className="group flex flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 hover:border-[var(--accent)]"
            >
              <div className="space-y-2.5">
                <div className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--accent)]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <h2 className="text-base font-semibold text-[var(--text)]">{card.title}</h2>
                <p className="text-sm text-[var(--muted)]">{card.description}</p>
              </div>
              <div className="mt-5 flex items-center gap-1.5 text-xs font-medium text-[var(--accent)]">
                <span>{card.cta}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
            </Link>
          );
        })}
      </section>

      <section
        data-layout-check
        aria-label="Recent live price drops"
        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <TrendingDown className="h-4 w-4 text-[var(--status-ok)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--text)]">Recent Live Price Drops</h2>
          </div>
          <span className="font-mono-spec text-[11px] text-[var(--muted)]">
            Verified scraped offers only
          </span>
        </div>

        {drops.length > 0 ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {drops.map((drop) => (
              <Link
                key={drop.partId}
                href={`/parts/${drop.category}/${drop.partId}`}
                className="flex min-w-0 items-center justify-between gap-3 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 hover:border-[var(--accent)]"
              >
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div className="truncate font-mono-spec text-[10px] uppercase text-[var(--muted)]">
                    {CATEGORY_LABELS[drop.category]} · {drop.retailerName}
                  </div>
                  <div className="truncate text-xs font-medium text-[var(--text)]">{drop.name}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div data-price className="tabular-nums text-xs font-semibold text-[var(--text)]">
                    {formatINR(drop.priceInr)}
                  </div>
                  <div className="font-mono-spec text-[10px] text-[var(--status-ok)]">
                    -{drop.dropPct}% vs MRP
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <p data-testid="home-drops-empty" className="mt-3 text-xs text-[var(--muted)]">
            No live scraped price drops recorded yet. Real Indian store drops appear here
            automatically after scheduled daily syncs (synthetic demo data is never shown as a live
            drop).
          </p>
        )}
      </section>

      <section
        data-layout-check
        className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-5 py-4 text-xs text-[var(--muted)]"
      >
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span>
            Reference budget floor:{" "}
            <strong data-price className="tabular-nums text-[var(--text)]">
              {formatINR(45000)}
            </strong>
          </span>
          <span>
            Snapshot time: <span className="font-mono-spec text-[var(--text)]">{stampedAt}</span>
          </span>
        </div>
        <Link href="/status" className="font-medium text-[var(--accent)] hover:underline">
          View store sync status
        </Link>
      </section>
    </div>
  );
}
