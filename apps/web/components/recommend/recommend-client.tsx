"use client";

import { evaluateBuild, resolveBuild } from "@rig/engine";
import {
  type CpuVendorPreference,
  solve,
  WORKLOAD_PROFILES,
  WORKLOADS,
  type Workload,
} from "@rig/recommender";
import {
  CATEGORY_LABELS,
  type CatalogPart,
  formatINR,
  formatINRCompact,
  PART_CATEGORIES,
  type PartCategory,
} from "@rig/schema";
import { AlertTriangle, CheckCircle2, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { OpenInBuilderButton } from "@/components/builds/open-in-builder-button";
import type { CatalogSnapshot, CatalogSnapshotPart } from "@/lib/catalog-types";

const BUDGET_PRESETS = [
  45_000, 60_000, 80_000, 100_000, 120_000, 150_000, 200_000, 300_000, 350_000,
];

export function RecommendClient({ snapshot }: { snapshot: CatalogSnapshot }) {
  const [budgetInr, setBudgetInr] = useState<number>(120_000);
  const [workload, setWorkload] = useState<Workload>("gaming_1440p");
  const [monitor, setMonitor] = useState(false);
  const [ups, setUps] = useState(false);
  const [compact, setCompact] = useState(false);
  const [wifi, setWifi] = useState(true);
  const [cpuVendor, setCpuVendor] = useState<CpuVendorPreference>("any");

  const partMap = useMemo(() => {
    const map = new Map<string, CatalogPart>();
    for (const p of snapshot.parts) map.set(p.id, p);
    return map;
  }, [snapshot.parts]);

  const snapMap = useMemo(() => {
    const map = new Map<string, CatalogSnapshotPart>();
    for (const p of snapshot.parts) map.set(p.id, p);
    return map;
  }, [snapshot.parts]);

  const result = useMemo(
    () =>
      solve(
        {
          budgetInr,
          workload,
          options: { monitor, ups, compact, wifi, cpuVendor },
        },
        snapshot,
      ),
    [budgetInr, workload, monitor, ups, compact, wifi, cpuVendor, snapshot],
  );

  const solvedRows = useMemo(() => {
    if (result.status !== "ok") return null;
    const resolved = resolveBuild(result.build, partMap);
    const evaluation = evaluateBuild(resolved);

    const rows: {
      category: PartCategory;
      partId: string;
      name: string;
      priceInr: number | null;
      qty: number;
    }[] = [];
    for (const cat of PART_CATEGORIES) {
      if (cat === "memory" || cat === "storage" || cat === "monitor") {
        for (const entry of result.build.items[cat]) {
          const sp = snapMap.get(entry.id);
          rows.push({
            category: cat,
            partId: entry.id,
            name: sp?.name ?? entry.id,
            priceInr: sp?.best ? sp.best.priceInr * entry.qty : null,
            qty: entry.qty,
          });
        }
      } else {
        const id = result.build.items[cat];
        if (!id) continue;
        const sp = snapMap.get(id);
        rows.push({
          category: cat,
          partId: id,
          name: sp?.name ?? id,
          priceInr: sp?.best ? sp.best.priceInr : null,
          qty: 1,
        });
      }
    }

    const errors = evaluation.issues.filter((i) => i.severity === "error").length;
    return {
      rows,
      dcPeakW: evaluation.power.dcPeakW,
      psuWattageW: evaluation.power.psuWattageW,
      errors,
    };
  }, [result, partMap, snapMap]);

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border)] pb-4">
        <p className="font-mono-spec text-xs uppercase tracking-wider text-[var(--muted)]">
          Deterministic Constraint Solver
        </p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
          Build Recommender
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Every recommendation is checked against physical clearance, wattage headroom, and live
          in-stock Indian store prices.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start">
        {/* Left: 3-step Wizard Controls */}
        <section
          data-layout-check
          aria-label="Recommender inputs"
          className="space-y-6 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
        >
          {/* Step 1: Budget */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="budget-slider"
                className="font-mono-spec text-xs font-medium uppercase tracking-wider text-[var(--muted)]"
              >
                1. Budget (INR)
              </label>
              <span
                data-testid="recommend-budget-display"
                data-price
                className="tabular-nums text-lg font-semibold text-[var(--text)]"
              >
                {formatINR(budgetInr)}
              </span>
            </div>

            <input
              id="budget-slider"
              data-testid="budget-slider"
              type="range"
              min={45_000}
              max={350_000}
              step={5_000}
              value={budgetInr}
              onChange={(e) => setBudgetInr(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />

            <div className="flex flex-wrap gap-1.5">
              {BUDGET_PRESETS.map((preset) => {
                const active = budgetInr === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`budget-preset-${preset}`}
                    onClick={() => setBudgetInr(preset)}
                    className={`rounded-md border px-2.5 py-1 font-mono-spec text-xs tabular-nums ${
                      active
                        ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-[var(--accent-fg)]"
                        : "border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text)] hover:border-[var(--accent)]"
                    }`}
                  >
                    {formatINRCompact(preset)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Workload */}
          <div className="space-y-2.5 border-t border-[var(--border)] pt-5">
            <p className="font-mono-spec text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
              2. Primary Workload
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {WORKLOADS.map((wl) => {
                const prof = WORKLOAD_PROFILES[wl];
                const active = workload === wl;
                return (
                  <button
                    key={wl}
                    type="button"
                    data-testid={`workload-${wl}`}
                    aria-pressed={active}
                    onClick={() => setWorkload(wl)}
                    className={`rounded-md border p-2.5 text-left ${
                      active
                        ? "border-[var(--accent)] bg-[var(--surface-elevated)]"
                        : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]"
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--text)]">{prof.label}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--muted)]">
                      {prof.shortDescription}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Options */}
          <div className="space-y-3 border-t border-[var(--border)] pt-5">
            <div className="flex items-center gap-1.5 font-mono-spec text-xs font-medium uppercase tracking-wider text-[var(--muted)]">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>3. Constraints &amp; Preferences</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { id: "opt-monitor", label: "Include Monitor", checked: monitor, set: setMonitor },
                { id: "opt-ups", label: "Include UPS", checked: ups, set: setUps },
                {
                  id: "opt-compact",
                  label: "Compact (mATX/ITX)",
                  checked: compact,
                  set: setCompact,
                },
                { id: "opt-wifi", label: "Built-in Wi-Fi", checked: wifi, set: setWifi },
              ].map((toggle) => (
                <label
                  key={toggle.id}
                  htmlFor={toggle.id}
                  className="flex cursor-pointer items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
                >
                  <input
                    id={toggle.id}
                    data-testid={toggle.id}
                    type="checkbox"
                    checked={toggle.checked}
                    onChange={(e) => toggle.set(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                  />
                  <span>{toggle.label}</span>
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-[var(--muted)]">CPU Vendor</span>
              <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5">
                {(["any", "amd", "intel"] as const).map((vendor) => (
                  <button
                    key={vendor}
                    type="button"
                    data-testid={`vendor-${vendor}`}
                    onClick={() => setCpuVendor(vendor)}
                    className={`rounded px-3 py-1 text-xs font-medium uppercase ${
                      cpuVendor === vendor
                        ? "bg-[var(--accent)] font-semibold text-[var(--accent-fg)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text)]"
                    }`}
                  >
                    {vendor}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right: Deterministic Result Card */}
        <section
          data-layout-check
          aria-label="Recommendation result"
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)]"
        >
          {result.status === "infeasible" ? (
            <div data-testid="recommend-infeasible" className="space-y-4 p-5">
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warn)]"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-[var(--text)]">
                    Budget below minimum for {WORKLOAD_PROFILES[workload].label}
                  </h2>
                  <p className="text-sm text-[var(--muted)]">{result.reason}</p>
                </div>
              </div>

              {result.minimumBudgetInr > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] p-3.5">
                  <div>
                    <div className="font-mono-spec text-[11px] uppercase tracking-wider text-[var(--muted)]">
                      Minimum Feasible Budget
                    </div>
                    <div
                      data-testid="infeasible-min-budget"
                      data-price
                      className="tabular-nums text-lg font-semibold text-[var(--text)]"
                    >
                      {formatINR(result.minimumBudgetInr)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="raise-budget-btn"
                      onClick={() =>
                        setBudgetInr(
                          Math.min(350_000, Math.ceil(result.minimumBudgetInr / 5_000) * 5_000),
                        )
                      }
                      className="rounded-md bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)]"
                    >
                      Raise budget to fit
                    </button>
                    {result.closestBuild ? (
                      <OpenInBuilderButton
                        build={result.closestBuild}
                        label="Open closest in builder"
                        variant="secondary"
                        testId="open-closest-btn"
                      />
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div data-testid="recommend-result" className="divide-y divide-[var(--border)]">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--surface)] p-4 sm:p-5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded bg-[var(--status-ok-bg)] px-2 py-0.5 font-mono-spec text-[11px] text-[var(--status-ok)]">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>Compatible ({solvedRows?.errors ?? 0} errors)</span>
                    </span>
                    <span className="font-mono-spec text-xs text-[var(--muted)]">
                      {solvedRows?.dcPeakW ?? 0} W peak
                      {solvedRows?.psuWattageW ? ` / ${solvedRows.psuWattageW} W PSU` : ""}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2.5">
                    <span
                      data-testid="recommend-total"
                      data-price
                      className="tabular-nums text-2xl font-semibold text-[var(--text)]"
                    >
                      {formatINR(result.totalInr)}
                    </span>
                    <span className="font-mono-spec text-xs text-[var(--muted)]">
                      ({formatINR(Math.max(0, budgetInr - result.totalInr))} under cap)
                    </span>
                  </div>
                </div>

                <OpenInBuilderButton
                  build={result.build}
                  label="Open in builder"
                  testId="recommend-open-builder-btn"
                />
              </div>

              {/* Explanations */}
              <div className="space-y-2 p-4 sm:p-5">
                <h2 className="font-mono-spec text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                  Why these parts
                </h2>
                <ul className="space-y-2">
                  {result.explanations.map((exp) => (
                    <li
                      key={`${exp.slot}-${exp.headline}`}
                      className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
                    >
                      <div className="text-xs font-semibold text-[var(--text)]">{exp.headline}</div>
                      <div className="mt-0.5 text-xs text-[var(--muted)]">{exp.detail}</div>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Part List */}
              <div className="divide-y divide-[var(--border)]">
                {solvedRows?.rows.map((row) => (
                  <div
                    key={`${row.category}-${row.partId}`}
                    data-testid={`recommend-row-${row.category}`}
                    className="grid grid-cols-[110px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <span className="text-xs font-medium text-[var(--muted)]">
                      {CATEGORY_LABELS[row.category]}
                    </span>
                    <div className="min-w-0 text-xs sm:text-sm" data-clip-check>
                      <Link
                        href={`/parts/${row.category}/${row.partId}`}
                        className="font-medium text-[var(--text)] hover:text-[var(--accent)]"
                      >
                        {row.qty > 1 ? `${row.name} (x${row.qty})` : row.name}
                      </Link>
                    </div>
                    {row.priceInr !== null ? (
                      <span
                        data-price
                        className="tabular-nums text-right text-xs font-medium text-[var(--text)] sm:text-sm"
                      >
                        {formatINR(row.priceInr)}
                      </span>
                    ) : (
                      <span className="font-mono-spec text-xs text-[var(--muted)]">
                        Unavailable
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
