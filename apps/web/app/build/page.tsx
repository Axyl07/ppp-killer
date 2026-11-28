import { CATEGORY_LABELS, CORE_CATEGORIES, formatINR, SECONDARY_CATEGORIES } from "@rig/schema";
import { ChevronDown, Plus } from "lucide-react";
import Link from "next/link";

export default function BuildPage() {
  const zeroPrice = formatINR(0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
            System Builder
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Core 8 components stay visible. Power backup and display live in the collapsible drawer
            below.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono-spec">
            0 / 8 core selected
          </span>
        </div>
      </div>

      <div
        data-testid="mobile-total-bar"
        data-layout-check
        className="sticky top-0 z-10 flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 lg:hidden"
      >
        <div className="flex items-baseline gap-2">
          <span className="text-[11px] uppercase tracking-wider text-[var(--muted)]">Total</span>
          <span data-price className="tabular-nums text-base font-semibold text-[var(--text)]">
            {zeroPrice}
          </span>
        </div>
        <div className="font-mono-spec text-xs text-[var(--muted)]">0 W · Empty</div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        <div className="space-y-4">
          <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            <div className="hidden grid-cols-[150px_minmax(0,1fr)_120px_100px_96px] gap-3 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] uppercase tracking-wider text-[var(--muted)] md:grid">
              <span>Component</span>
              <span>Selection</span>
              <span>Key Spec</span>
              <span className="text-right">Price</span>
              <span className="text-right">Action</span>
            </div>

            <div className="divide-y divide-[var(--border)]">
              {CORE_CATEGORIES.map((category) => (
                <div
                  key={category}
                  data-testid="build-row"
                  data-slot={category}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 md:grid-cols-[150px_minmax(0,1fr)_120px_100px_96px] md:gap-3"
                >
                  <div className="text-sm font-medium text-[var(--text)]">
                    {CATEGORY_LABELS[category]}
                  </div>
                  <div
                    data-price
                    className="tabular-nums text-right text-sm text-[var(--muted)] md:order-4"
                  >
                    {zeroPrice}
                  </div>
                  <div
                    className="text-xs text-[var(--muted)] md:order-2 md:text-sm"
                    data-clip-check
                  >
                    No part selected
                  </div>
                  <div className="hidden font-mono-spec text-xs text-[var(--muted)] md:order-3 md:block">
                    —
                  </div>
                  <div className="text-right md:order-5">
                    <Link
                      href={`/parts/${category}?pick=1`}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Choose</span>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <details
            data-testid="secondary-slots"
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)]"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-[var(--text)]">
              <span>Power backup &amp; display (UPS, Monitor)</span>
              <ChevronDown className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
            </summary>
            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {SECONDARY_CATEGORIES.map((category) => (
                <div
                  key={category}
                  data-testid="build-row"
                  data-slot={category}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 md:grid-cols-[150px_minmax(0,1fr)_120px_100px_96px] md:gap-3"
                >
                  <div className="text-sm font-medium text-[var(--text)]">
                    {CATEGORY_LABELS[category]}
                  </div>
                  <div
                    data-price
                    className="tabular-nums text-right text-sm text-[var(--muted)] md:order-4"
                  >
                    {zeroPrice}
                  </div>
                  <div className="text-xs text-[var(--muted)] md:order-2 md:text-sm">Optional</div>
                  <div className="hidden font-mono-spec text-xs text-[var(--muted)] md:order-3 md:block">
                    —
                  </div>
                  <div className="text-right md:order-5">
                    <Link
                      href={`/parts/${category}?pick=1`}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Choose</span>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </details>
        </div>

        <aside
          data-testid="build-summary"
          data-layout-check
          aria-label="Build summary"
          className="space-y-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 lg:sticky lg:top-6"
        >
          <div className="flex items-baseline justify-between border-b border-[var(--border)] pb-3">
            <span className="text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
              Estimated Total
            </span>
            <span data-price className="tabular-nums text-xl font-semibold text-[var(--text)]">
              {zeroPrice}
            </span>
          </div>

          <dl className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-[var(--muted)]">Compatibility</dt>
              <dd className="rounded bg-[var(--status-info-bg)] px-2 py-0.5 font-mono-spec text-[var(--status-info)]">
                Empty build
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--muted)]">Estimated Peak Load</dt>
              <dd className="font-mono-spec tabular-nums text-[var(--text)]">0 W</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--muted)]">Recommended UPS</dt>
              <dd className="font-mono-spec text-[var(--muted)]">—</dd>
            </div>
          </dl>

          <p className="border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
            Interactive part selection, spec-filtered pickers, and live compatibility rules land in
            M2–M3.
          </p>
        </aside>
      </div>
    </div>
  );
}
