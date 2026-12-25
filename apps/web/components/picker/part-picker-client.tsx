"use client";

import {
  type Constraint,
  deserializeConstraint,
  filterCompatibleParts,
  resolveBuild,
} from "@rig/engine";
import { CATEGORY_LABELS, formatINR, PART_CATEGORIES, type PartCategory } from "@rig/schema";
import { ArrowLeft, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProductThumb, RetailerLogo } from "@/components/ui/media-badges";
import { useCatalog, useCategoryCatalog } from "@/lib/catalog-client";
import type { CatalogSnapshotPart } from "@/lib/catalog-types";
import { formatConstraintChip, formatKeySpec, partMatchesConstraint } from "@/lib/format-spec";
import { hasAnySelectedParts, useBuildStore } from "@/lib/store";

type PickerSortMode = "relevance" | "popularity" | "price_asc" | "price_desc";

const SHORT_TAB_LABELS: Record<PartCategory, string> = {
  cpu: "CPU",
  cpu_cooler: "Cooler",
  motherboard: "Motherboard",
  memory: "RAM",
  storage: "Storage",
  gpu: "GPU",
  case: "Case",
  psu: "PSU",
  ups: "UPS",
  monitor: "Monitor",
};

function getFacetValues(
  category: PartCategory,
  parts: CatalogSnapshotPart[],
): {
  label: string;
  options: string[];
  extract: (p: CatalogSnapshotPart) => string[];
} | null {
  switch (category) {
    case "cpu":
      return {
        label: "Socket",
        options: ["AM4", "AM5", "LGA1700", "LGA1851"],
        extract: (p) => (p.category === "cpu" && p.specs.socket ? [p.specs.socket] : []),
      };
    case "motherboard":
      return {
        label: "Socket",
        options: ["AM4", "AM5", "LGA1700", "LGA1851"],
        extract: (p) => (p.category === "motherboard" && p.specs.socket ? [p.specs.socket] : []),
      };
    case "memory":
      return {
        label: "Type",
        options: ["DDR4", "DDR5"],
        extract: (p) => (p.category === "memory" && p.specs.type ? [p.specs.type] : []),
      };
    case "cpu_cooler":
      return {
        label: "Cooler Type",
        options: ["air", "aio"],
        extract: (p) => (p.category === "cpu_cooler" && p.specs.type ? [p.specs.type] : []),
      };
    case "gpu":
      return {
        label: "Min VRAM",
        options: ["8", "12", "16"],
        extract: (p) => {
          if (p.category !== "gpu" || !p.specs.vram_gb) return [];
          const out: string[] = [];
          if (p.specs.vram_gb >= 8) out.push("8");
          if (p.specs.vram_gb >= 12) out.push("12");
          if (p.specs.vram_gb >= 16) out.push("16");
          return out;
        },
      };
    case "case":
      return {
        label: "Form Factor",
        options: ["E-ATX", "ATX", "mATX", "Mini-ITX"],
        extract: (p) =>
          p.category === "case" && p.specs.mobo_form_factors ? p.specs.mobo_form_factors : [],
      };
    case "psu":
      return {
        label: "Min Wattage",
        options: ["550", "650", "750", "850", "1000"],
        extract: (p) => {
          if (p.category !== "psu" || !p.specs.wattage_w) return [];
          return ["550", "650", "750", "850", "1000"].filter(
            (w) => (p.specs.wattage_w ?? 0) >= Number(w),
          );
        },
      };
    case "ups":
      return {
        label: "Waveform",
        options: ["pure_sine", "stepped_sine"],
        extract: (p) => (p.category === "ups" && p.specs.waveform ? [p.specs.waveform] : []),
      };
    case "monitor":
      return {
        label: "Resolution",
        options: ["1080p", "1440p", "4k"],
        extract: (p) =>
          p.category === "monitor" && p.specs.resolution ? [p.specs.resolution] : [],
      };
    case "storage":
      return {
        label: "Interface",
        options: ["nvme", "sata"],
        extract: (p) => (p.category === "storage" && p.specs.interface ? [p.specs.interface] : []),
      };
    default: {
      void parts;
      return null;
    }
  }
}

export function PartPickerClient({ category }: { category: PartCategory }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const build = useBuildStore((s) => s.build);
  const hydrated = useBuildStore((s) => s.hydrated);
  const selectPart = useBuildStore((s) => s.selectPart);

  const selectedBuildIds = useMemo(() => {
    const ids: string[] = [];
    const it = build.items;
    if (it.cpu) ids.push(it.cpu);
    if (it.cpu_cooler) ids.push(it.cpu_cooler);
    if (it.motherboard) ids.push(it.motherboard);
    if (it.gpu) ids.push(it.gpu);
    if (it.case) ids.push(it.case);
    if (it.psu) ids.push(it.psu);
    if (it.ups) ids.push(it.ups);
    for (const m of it.memory) ids.push(m.id);
    for (const s of it.storage) ids.push(s.id);
    for (const mon of it.monitor) ids.push(mon.id);
    return ids;
  }, [build.items]);

  const { catalog } = useCatalog(null, selectedBuildIds);
  const { categoryCatalog, loading } = useCategoryCatalog(category);
  const activeCatalog = categoryCatalog ?? catalog;

  const isPickMode = searchParams.get("pick") === "1";
  const constraintsKey = searchParams.getAll("c").join("\0");

  const initialConstraints = useMemo(() => {
    if (!constraintsKey) return [];
    const out: Constraint[] = [];
    for (const raw of constraintsKey.split("\0")) {
      const parsed = deserializeConstraint(raw);
      if (parsed) out.push(parsed);
    }
    return out;
  }, [constraintsKey]);

  const [constraints, setConstraints] = useState<Constraint[]>(initialConstraints);
  const [searchQuery, setSearchQuery] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [facetValue, setFacetValue] = useState("");
  const [sortBy, setSortBy] = useState<PickerSortMode>("relevance");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const userToggledCompatRef = useRef(false);
  const [compatOnly, setCompatOnly] = useState<boolean>(isPickMode || hasAnySelectedParts(build));

  // Once Zustand hydrates from localStorage, enable compatOnly if build is non-empty
  useEffect(() => {
    if (!hydrated || userToggledCompatRef.current) return;
    if (isPickMode || hasAnySelectedParts(build)) {
      setCompatOnly(true);
    }
  }, [hydrated, isPickMode, build]);

  // Sync URL constraints when route or constraint query changes
  useEffect(() => {
    setConstraints(initialConstraints);
    setFacetValue("");
    setBrandFilter("");
    setSearchQuery("");
    setVisibleLimit(60);
  }, [initialConstraints, category]);

  const catalogById = useMemo(() => {
    const map = new Map<string, CatalogSnapshotPart>();
    if (catalog) {
      for (const p of catalog.parts) map.set(p.id, p);
    }
    if (categoryCatalog) {
      for (const p of categoryCatalog.parts) map.set(p.id, p);
    }
    return map;
  }, [catalog, categoryCatalog]);

  const categoryParts = useMemo(
    () =>
      categoryCatalog
        ? categoryCatalog.parts
        : catalog
          ? catalog.parts.filter((p) => p.category === category)
          : [],
    [categoryCatalog, catalog, category],
  );

  const brandsInCat = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of categoryParts) seen.set(p.brandId, p.brand);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [categoryParts]);

  const facetConfig = useMemo(
    () => getFacetValues(category, categoryParts),
    [category, categoryParts],
  );

  const resolvedBuild = useMemo(() => resolveBuild(build, catalogById), [build, catalogById]);

  const evaluatedCandidates = useMemo(() => {
    return filterCompatibleParts(resolvedBuild, category, categoryParts);
  }, [resolvedBuild, category, categoryParts]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const maxP = maxPrice ? Number(maxPrice) : null;

    return evaluatedCandidates
      .filter(({ part, verdict }) => {
        if (compatOnly && verdict === "incompatible") return false;
        if (inStockOnly && !part.best) return false;
        if (brandFilter && part.brandId !== brandFilter) return false;
        if (
          maxP !== null &&
          Number.isFinite(maxP) &&
          (part.best?.priceInr ?? Number.POSITIVE_INFINITY) > maxP
        ) {
          return false;
        }
        if (q && !`${part.brand} ${part.name} ${part.series ?? ""}`.toLowerCase().includes(q)) {
          return false;
        }
        if (facetConfig && facetValue) {
          if (!facetConfig.extract(part).includes(facetValue)) return false;
        }
        for (const c of constraints) {
          if (!partMatchesConstraint(part, c)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Compatible & unverified always before incompatible when revealed
        const aRank = a.verdict === "incompatible" ? 1 : 0;
        const bRank = b.verdict === "incompatible" ? 1 : 0;
        if (aRank !== bRank) return aRank - bRank;

        const ap = a.part.best?.priceInr;
        const bp = b.part.best?.priceInr;

        if (sortBy === "popularity") {
          const aInStock = a.part.offers.filter((o) => o.stock === "in_stock").length;
          const bInStock = b.part.offers.filter((o) => o.stock === "in_stock").length;
          if (aInStock !== bInStock) return bInStock - aInStock;
          if (a.part.offers.length !== b.part.offers.length) {
            return b.part.offers.length - a.part.offers.length;
          }
          const aYear = a.part.releaseYear ?? 0;
          const bYear = b.part.releaseYear ?? 0;
          if (aYear !== bYear) return bYear - aYear;
          return a.part.name.localeCompare(b.part.name);
        }

        if (sortBy === "price_desc") {
          if (ap !== undefined && bp === undefined) return -1;
          if (ap === undefined && bp !== undefined) return 1;
          if (ap !== undefined && bp !== undefined && ap !== bp) return bp - ap;
          return a.part.name.localeCompare(b.part.name);
        }

        // "relevance" and "price_asc": cheapest in-stock price first, unpriced after
        const apVal = ap ?? Number.POSITIVE_INFINITY;
        const bpVal = bp ?? Number.POSITIVE_INFINITY;
        if (apVal !== bpVal) return apVal - bpVal;
        return a.part.name.localeCompare(b.part.name);
      });
  }, [
    evaluatedCandidates,
    compatOnly,
    inStockOnly,
    brandFilter,
    maxPrice,
    searchQuery,
    facetConfig,
    facetValue,
    constraints,
    sortBy,
  ]);

  const hiddenIncompatibleCount = useMemo(
    () => evaluatedCandidates.filter((c) => c.verdict === "incompatible").length,
    [evaluatedCandidates],
  );

  const handleSelect = (partId: string) => {
    selectPart(category, partId);
    router.push("/build");
  };

  const removeConstraint = (idx: number) => {
    setConstraints((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href="/build"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Builder</span>
            </Link>
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
            {isPickMode
              ? `Choose ${CATEGORY_LABELS[category]}`
              : `${CATEGORY_LABELS[category]} Catalog`}
          </h1>
        </div>

        <div className="font-mono-spec text-xs text-[var(--muted)] tabular-nums">
          Showing {visibleRows.length} of {categoryParts.length}
        </div>
      </div>

      <nav aria-label="Component categories" className="flex flex-wrap gap-1.5">
        {PART_CATEGORIES.map((cat) => {
          const active = cat === category;
          return (
            <Link
              key={cat}
              href={`/parts/${cat}${isPickMode ? "?pick=1" : ""}`}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text)]"
              }`}
            >
              {SHORT_TAB_LABELS[cat]}
            </Link>
          );
        })}
      </nav>

      <section
        data-layout-check
        aria-label="Part filters"
        className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--muted)]">Search</span>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter ${SHORT_TAB_LABELS[category]}...`}
                data-testid="picker-search"
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] py-1.5 pr-3 pl-8 text-sm text-[var(--text)] placeholder:text-[var(--muted)]"
              />
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--muted)]">Brand</span>
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              data-testid="picker-brand-filter"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
            >
              <option value="">All brands</option>
              {brandsInCat.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          {facetConfig ? (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--muted)]">{facetConfig.label}</span>
              <select
                value={facetValue}
                onChange={(e) => setFacetValue(e.target.value)}
                data-testid="picker-category-facet"
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)]"
              >
                <option value="">Any</option>
                {facetConfig.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--muted)]">Max Price (INR)</span>
            <input
              type="number"
              min={0}
              step={1000}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="e.g. 50000"
              data-testid="picker-max-price"
              className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm tabular-nums text-[var(--text)] placeholder:text-[var(--muted)]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--text)]">
              <input
                type="checkbox"
                checked={compatOnly}
                onChange={(e) => {
                  userToggledCompatRef.current = true;
                  setCompatOnly(e.target.checked);
                }}
                data-testid="compat-only-toggle"
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>
                Compatible only
                {hiddenIncompatibleCount > 0 && compatOnly
                  ? ` (${hiddenIncompatibleCount} incompatible hidden)`
                  : ""}
              </span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--text)]">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                data-testid="in-stock-toggle"
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>In stock only</span>
            </label>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--muted)]">
            <span className="font-medium">Sort</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as PickerSortMode)}
              aria-label="Sort parts"
              data-testid="picker-sort"
              className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--text)]"
            >
              <option value="relevance">Relevance</option>
              <option value="popularity">Popularity</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </label>

          {constraints.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {constraints.map((c, idx) => (
                <span
                  key={`${c.field}-${c.op}-${idx}`}
                  data-testid="constraint-chip"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-0.5 font-mono-spec text-xs text-[var(--accent)]"
                >
                  <span>{formatConstraintChip(c)}</span>
                  <button
                    type="button"
                    onClick={() => removeConstraint(idx)}
                    aria-label={`Remove filter ${formatConstraintChip(c)}`}
                    className="hover:text-[var(--text)]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <section
        data-layout-check
        aria-label={`${CATEGORY_LABELS[category]} list`}
        className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="hidden grid-cols-[minmax(0,1.6fr)_160px_100px_150px_90px] gap-3 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] uppercase tracking-wider text-[var(--muted)] md:grid">
          <span>Model</span>
          <span>Key Specs</span>
          <span className="text-right">Price</span>
          <span>Store</span>
          <span className="text-right">Action</span>
        </div>

        {loading ? (
          <div className="px-4 py-8 text-center text-sm text-[var(--muted)]">
            Loading catalog...
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-[var(--muted)]">
            No matching parts found. Try relaxing a filter, or unchecking{" "}
            {inStockOnly ? "In stock only" : "Compatible only"}.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {visibleRows.slice(0, visibleLimit).map(({ part, verdict, issues }) => {
              const firstError = issues.find((i) => i.severity === "error");
              const storeName = part.best
                ? (activeCatalog?.retailers[part.best.retailerId]?.name ?? part.best.retailerId)
                : "Out of stock";
              const isIncompatible = verdict === "incompatible";

              return (
                <div
                  key={part.id}
                  data-testid={`picker-row-${part.id}`}
                  data-verdict={verdict}
                  className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 md:grid-cols-[minmax(0,1.6fr)_160px_100px_150px_90px] md:gap-3 ${
                    isIncompatible ? "opacity-60" : ""
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <ProductThumb
                      partId={part.id}
                      name={part.name}
                      category={part.category}
                      imageUrl={part.imageUrl}
                      size="md"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/parts/${category}/${part.id}`}
                          className="text-sm font-medium text-[var(--text)] hover:text-[var(--accent)]"
                        >
                          {part.name}
                        </Link>
                        {verdict === "unverified" || part.specConfidence === "unverified" ? (
                          <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono-spec text-[10px] text-[var(--muted)]">
                            Unverified
                          </span>
                        ) : null}
                        {isIncompatible ? (
                          <span className="rounded bg-[var(--status-err-bg)] px-1.5 py-0.5 font-mono-spec text-[10px] text-[var(--status-err)]">
                            Incompatible
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono-spec text-xs text-[var(--muted)] md:hidden">
                        <span>{formatKeySpec(part)}</span>
                        <span>·</span>
                        {part.best ? (
                          <span className="inline-flex items-center gap-1">
                            <RetailerLogo
                              retailerId={part.best.retailerId}
                              name={storeName}
                              size={14}
                            />
                            <span>{storeName}</span>
                          </span>
                        ) : (
                          <span>{storeName}</span>
                        )}
                      </div>
                      {isIncompatible && firstError ? (
                        <p
                          data-testid={`incompat-reason-${part.id}`}
                          className="text-xs text-[var(--status-err)]"
                        >
                          {firstError.detail}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div
                    data-price
                    className="tabular-nums text-right text-sm font-medium text-[var(--text)] md:order-3"
                  >
                    {part.best ? formatINR(part.best.priceInr) : formatINR(0)}
                  </div>

                  <div className="hidden font-mono-spec text-xs text-[var(--muted)] md:order-2 md:block">
                    {formatKeySpec(part)}
                  </div>

                  <div className="hidden min-w-0 text-xs text-[var(--muted)] md:order-4 md:block">
                    {part.best ? (
                      <span className="inline-flex max-w-full items-center gap-1.5 text-[var(--text-secondary)]">
                        <RetailerLogo
                          retailerId={part.best.retailerId}
                          name={storeName}
                          size={18}
                        />
                        <span className="truncate">{storeName}</span>
                      </span>
                    ) : (
                      <span>{storeName}</span>
                    )}
                  </div>

                  <div className="col-span-2 flex justify-end md:col-span-1 md:order-5">
                    <button
                      type="button"
                      onClick={() => handleSelect(part.id)}
                      data-testid={`select-part-${part.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              );
            })}
            {visibleRows.length > visibleLimit ? (
              <div className="flex items-center justify-center px-4 py-3">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + 100)}
                  className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  Show more ({visibleRows.length - visibleLimit} remaining)
                </button>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
