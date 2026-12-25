import {
  APP_NAME,
  CATEGORY_LABELS,
  exportBuildPlainText,
  exportBuildRedditMarkdown,
  formatINR,
} from "@rig/schema";
import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompatPanel } from "@/components/compat/compat-panel";
import { SharedBuildActions } from "@/components/share/shared-build-actions";
import { getHydratedSharedBuild } from "@/lib/share-server";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const shared = await getHydratedSharedBuild(slug, false);
  if (!shared) {
    return { title: `Build Not Found — ${APP_NAME}` };
  }
  const title = shared.build.name?.trim() || `Shared PC Build (${slug})`;
  const desc = `${formatINR(shared.optimization.totalInr)} · ${shared.evaluation.power.dcPeakW} W peak · ${shared.compatSummary}`;
  return {
    title: `${title} — ${APP_NAME}`,
    description: desc,
    openGraph: {
      title: `${title} — ${APP_NAME}`,
      description: desc,
      images: [{ url: `/b/${slug}/opengraph-image`, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} — ${APP_NAME}`,
      description: desc,
      images: [`/b/${slug}/opengraph-image`],
    },
  };
}

export default async function SharedBuildPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const shared = await getHydratedSharedBuild(slug, true);
  if (!shared) {
    notFound();
  }

  const baseUrl = (process.env.APP_URL ?? "https://rigcraft.in").replace(/\/$/, "");
  const shareUrl = `${baseUrl}/b/${shared.slug}`;
  const title = shared.build.name?.trim() || "Shared Indian PC Build";

  const exportInput = {
    title,
    rows: shared.rows,
    totalInr: shared.optimization.totalInr,
    dcPeakW: shared.evaluation.power.dcPeakW,
    psuWattageW: shared.evaluation.power.psuWattageW ?? null,
    upsSummary: shared.upsSummary !== "—" ? shared.upsSummary : undefined,
    compatSummary: shared.compatSummary,
    compatibilityNotes: shared.compatibilityNotes,
    shareUrl,
  };
  const redditMarkdown = exportBuildRedditMarkdown(exportInput);
  const plainText = exportBuildPlainText(exportInput);

  const badgeClass =
    shared.evaluation.status === "errors"
      ? "bg-[var(--status-err-bg)] text-[var(--status-err)]"
      : shared.evaluation.status === "warnings"
        ? "bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
        : "bg-[var(--status-ok-bg)] text-[var(--status-ok)]";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1">
          <p className="font-mono-spec text-xs text-[var(--muted)]">
            Shared Build · <span className="text-[var(--text)]">/b/{shared.slug}</span>
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
            {title}
          </h1>
          <div className="flex flex-wrap items-center gap-2 pt-1 font-mono-spec text-xs">
            <span className={`rounded px-2 py-0.5 font-semibold ${badgeClass}`}>
              {shared.compatSummary}
            </span>
            <span className="text-[var(--muted)]">
              Peak Load: {shared.evaluation.power.dcPeakW} W
              {shared.evaluation.power.psuWattageW
                ? ` / ${shared.evaluation.power.psuWattageW} W PSU`
                : ""}
            </span>
            {shared.upsSummary !== "—" ? (
              <span className="text-[var(--muted)]">· UPS: {shared.upsSummary}</span>
            ) : null}
          </div>
        </div>

        <SharedBuildActions
          slug={shared.slug}
          build={shared.build}
          redditMarkdown={redditMarkdown}
          plainText={plainText}
        />
      </div>

      <section
        data-layout-check
        aria-label="Shared build components"
        className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="hidden grid-cols-[150px_minmax(0,1.6fr)_140px_110px] gap-3 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)] sm:grid">
          <span>Component</span>
          <span>Selection</span>
          <span>Store</span>
          <span className="text-right">Price</span>
        </div>

        <div className="divide-y divide-[var(--border)]">
          {shared.rows.map((row) => (
            <div
              key={`${row.category}-${row.partId}`}
              data-testid={`shared-row-${row.category}`}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)] sm:grid-cols-[150px_minmax(0,1.6fr)_140px_110px] sm:gap-3"
            >
              <div className="text-sm font-medium text-[var(--text)]">
                {CATEGORY_LABELS[row.category]}
              </div>

              {row.priceInr !== null ? (
                <div
                  data-price
                  className="tabular-nums text-right text-sm font-semibold text-[var(--text)] sm:order-4"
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
                    className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--accent)]"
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-3">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
            Estimated Total (live Indian store pricing · shipping not included)
          </span>
          <span
            data-testid="shared-total-price"
            data-price
            className="tabular-nums text-lg font-bold text-[var(--text)]"
          >
            {formatINR(shared.optimization.totalInr)}
          </span>
        </div>
      </section>

      <CompatPanel issues={shared.evaluation.issues} />
    </div>
  );
}
