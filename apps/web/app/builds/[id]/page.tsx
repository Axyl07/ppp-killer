import { APP_NAME, CATEGORY_LABELS, formatINR, formatINRCompact } from "@rig/schema";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OpenInBuilderButton } from "@/components/builds/open-in-builder-button";
import { getHydratedFeaturedBuildById } from "@/lib/featured-server";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const item = await getHydratedFeaturedBuildById(id);
  if (!item) {
    return { title: `Build Not Found — ${APP_NAME}` };
  }
  return {
    title: `${item.featured.title} — ${APP_NAME}`,
    description: item.featured.tagline,
  };
}

export default async function FeaturedBuildDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = await getHydratedFeaturedBuildById(id);
  if (!item) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/builds"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--accent)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Featured Builds</span>
        </Link>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1">
          <p className="font-mono-spec text-xs uppercase tracking-wider text-[var(--muted)]">
            Featured {item.featured.tier} Build · Target{" "}
            {formatINRCompact(item.featured.targetBudgetInr)}
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
            {item.featured.title}
          </h1>
          <p className="text-sm text-[var(--muted)]">{item.featured.tagline}</p>
          <div className="flex flex-wrap items-center gap-2 pt-1 font-mono-spec text-xs">
            <span className="rounded bg-[var(--status-ok-bg)] px-2 py-0.5 text-[var(--status-ok)]">
              {item.compatSummary}
            </span>
            <span className="text-[var(--muted)]">
              Peak Load: {item.dcPeakW} W{item.psuWattageW ? ` / ${item.psuWattageW} W PSU` : ""}
            </span>
          </div>
        </div>

        <OpenInBuilderButton
          build={item.featured.build}
          label="Open in builder"
          testId="featured-detail-open-btn"
        />
      </div>

      <section
        data-layout-check
        aria-label="Build notes and highlights"
        className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
      >
        <p className="text-sm text-[var(--text-secondary)]">{item.featured.notes}</p>
        <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--muted)]">
          {item.featured.highlights.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      </section>

      <section
        data-layout-check
        aria-label="Featured build components"
        className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="hidden grid-cols-[150px_minmax(0,1.6fr)_140px_110px] gap-3 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] uppercase tracking-wider text-[var(--muted)] sm:grid">
          <span>Component</span>
          <span>Selection</span>
          <span>Store</span>
          <span className="text-right">Price</span>
        </div>

        <div className="divide-y divide-[var(--border)]">
          {item.rows.map((row) => (
            <div
              key={`${row.category}-${row.partId}`}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 sm:grid-cols-[150px_minmax(0,1.6fr)_140px_110px] sm:gap-3"
            >
              <div className="text-sm font-medium text-[var(--text)]">
                {CATEGORY_LABELS[row.category]}
              </div>

              {row.priceInr !== null ? (
                <div
                  data-price
                  className="tabular-nums text-right text-sm font-medium text-[var(--text)] sm:order-4"
                >
                  {formatINR(row.priceInr)}
                </div>
              ) : (
                <div className="text-right font-mono-spec text-xs text-[var(--muted)] sm:order-4">
                  Unavailable
                </div>
              )}

              <div className="min-w-0 text-xs sm:order-2 sm:text-sm" data-clip-check>
                <Link
                  href={`/parts/${row.category}/${row.partId}`}
                  className="font-medium text-[var(--text)] hover:text-[var(--accent)]"
                >
                  {row.qty && row.qty > 1 ? `${row.name} (x${row.qty})` : row.name}
                </Link>
              </div>

              <div className="hidden text-xs text-[var(--muted)] sm:order-3 sm:block">
                {row.url ? (
                  <a
                    href={row.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-[var(--accent)]"
                  >
                    <span>{row.storeName}</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : (
                  row.storeName
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
            Estimated Total (live Indian store pricing · shipping not included)
          </span>
          {item.totalInr !== null ? (
            <span
              data-testid="featured-detail-total"
              data-price
              className="tabular-nums text-lg font-semibold text-[var(--text)]"
            >
              {formatINR(item.totalInr)}
            </span>
          ) : (
            <span className="font-mono-spec text-xs text-[var(--muted)]">Unavailable</span>
          )}
        </div>
      </section>
    </div>
  );
}
