import { APP_NAME, formatINR, formatINRCompact } from "@rig/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { OpenInBuilderButton } from "@/components/builds/open-in-builder-button";
import { getHydratedFeaturedBuilds } from "@/lib/featured-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Featured India Builds — ${APP_NAME}`,
  description:
    "Curated ₹50k to ₹2L Gaming and Creator reference PC builds for India with live store totals and zero compatibility errors.",
};

export default async function BuildsPage() {
  const builds = await getHydratedFeaturedBuilds();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1">
          <p className="font-mono-spec text-xs uppercase tracking-wider text-[var(--muted)]">
            Curated Reference Configurations
          </p>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
            Featured India Builds
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Eight spec-verified Gaming and Creator rigs from ₹50k to ₹2L, priced live across Indian
            stores.
          </p>
        </div>

        <Link
          href="/recommend"
          className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          Custom budget? Try Recommender
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {builds.map((item) => (
          <article
            key={item.featured.id}
            data-layout-check
            data-testid={`featured-card-${item.featured.id}`}
            className="flex flex-col justify-between gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono-spec text-[11px] uppercase tracking-wider">
                    <span className="rounded bg-[var(--surface-elevated)] px-2 py-0.5 text-[var(--text-secondary)]">
                      {item.featured.tier}
                    </span>
                    <span className="text-[var(--muted)]">
                      Target {formatINRCompact(item.featured.targetBudgetInr)}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-[var(--text)]">
                    <Link
                      href={`/builds/${item.featured.id}`}
                      className="hover:text-[var(--accent)]"
                    >
                      {item.featured.title}
                    </Link>
                  </h2>
                </div>

                {item.totalInr !== null ? (
                  <div className="shrink-0 text-right">
                    <div
                      data-price
                      className="tabular-nums text-base font-semibold text-[var(--text)]"
                    >
                      {formatINR(item.totalInr)}
                    </div>
                    <div className="font-mono-spec text-[11px] text-[var(--muted)]">live total</div>
                  </div>
                ) : (
                  <div className="shrink-0 font-mono-spec text-xs text-[var(--muted)]">
                    Unavailable
                  </div>
                )}
              </div>

              <p className="text-xs text-[var(--muted)]">{item.featured.tagline}</p>

              <div className="grid grid-cols-2 gap-2 rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs">
                <div className="min-w-0" data-clip-check>
                  <div className="font-mono-spec text-[10px] uppercase text-[var(--muted)]">
                    CPU
                  </div>
                  <div className="truncate font-medium text-[var(--text)]">{item.cpuName}</div>
                </div>
                <div className="min-w-0" data-clip-check>
                  <div className="font-mono-spec text-[10px] uppercase text-[var(--muted)]">
                    GPU
                  </div>
                  <div className="truncate font-medium text-[var(--text)]">{item.gpuName}</div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
              <div className="flex items-center gap-2 font-mono-spec text-[11px]">
                <span className="rounded bg-[var(--status-ok-bg)] px-2 py-0.5 text-[var(--status-ok)]">
                  {item.compatSummary}
                </span>
                <span className="text-[var(--muted)]">{item.dcPeakW} W</span>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href={`/builds/${item.featured.id}`}
                  data-testid={`featured-inspect-${item.featured.id}`}
                  className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  Details
                </Link>
                <OpenInBuilderButton
                  build={item.featured.build}
                  label="Open"
                  variant="primary"
                  testId={`featured-open-${item.featured.id}`}
                />
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
