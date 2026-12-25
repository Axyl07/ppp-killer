"use client";

import {
  type Constraint,
  deserializeConstraint,
  evaluateBuild,
  filterCompatibleParts,
  resolveBuild,
} from "@rig/engine";
import { type CartItem, optimizeCart, type PricedOffer } from "@rig/pricing";
import { CATEGORY_LABELS, formatINR, PART_CATEGORIES, type PartCategory } from "@rig/schema";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Store,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProductThumb, RetailerLogo } from "@/components/ui/media-badges";
import { useCatalog, useCategoryCatalog } from "@/lib/catalog-client";
import type { CatalogSnapshotPart } from "@/lib/catalog-types";
import {
  formatConstraintChip,
  formatKeySpec,
  formatPricePerGb,
  partMatchesConstraint,
} from "@/lib/format-spec";
import { hasAnySelectedParts, useBuildStore } from "@/lib/store";

type PickerSortMode = "relevance" | "popularity" | "price_asc" | "price_desc";
const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];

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

function buildPageRange(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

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
  const [retailerFilter, setRetailerFilter] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [facetValue, setFacetValue] = useState("");
  const [sortBy, setSortBy] = useState<PickerSortMode>("relevance");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(50);
  const userToggledCompatRef = useRef(false);
  const listTopRef = useRef<HTMLDivElement>(null);
  const [compatOnly, setCompatOnly] = useState<boolean>(isPickMode || hasAnySelectedParts(build));

  useEffect(() => {
    if (!hydrated || userToggledCompatRef.current) return;
    if (isPickMode || hasAnySelectedParts(build)) {
      setCompatOnly(true);
    }
  }, [hydrated, isPickMode, build]);

  useEffect(() => {
    setConstraints(initialConstraints);
    setFacetValue("");
    setBrandFilter("");
    setRetailerFilter("");
    setSearchQuery("");
    setCurrentPage(1);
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

  const retailersInCat = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of categoryParts) {
      const seenForPart = new Set<string>();
      for (const o of p.offers) {
        if (o.stock === "in_stock" && !seenForPart.has(o.retailerId)) {
          seenForPart.add(o.retailerId);
          counts.set(o.retailerId, (counts.get(o.retailerId) ?? 0) + 1);
        }
      }
    }
    return [...counts.entries()]
      .map(([id, count]) => ({
        id,
        name: activeCatalog?.retailers[id]?.name ?? id,
        count,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [categoryParts, activeCatalog]);

  const facetConfig = useMemo(
    () => getFacetValues(category, categoryParts),
    [category, categoryParts],
  );

  const resolvedBuild = useMemo(() => resolveBuild(build, catalogById), [build, catalogById]);

  const buildSummary = useMemo(() => {
    const evaluation = evaluateBuild(resolvedBuild);
    const items: CartItem[] = [];
    const it = build.items;
    if (it.cpu) items.push({ partId: it.cpu, qty: 1 });
    if (it.cpu_cooler) items.push({ partId: it.cpu_cooler, qty: 1 });
    if (it.motherboard) items.push({ partId: it.motherboard, qty: 1 });
    if (it.gpu) items.push({ partId: it.gpu, qty: 1 });
    if (it.case) items.push({ partId: it.case, qty: 1 });
    if (it.psu) items.push({ partId: it.psu, qty: 1 });
    if (it.ups) items.push({ partId: it.ups, qty: 1 });
    for (const m of it.memory) items.push({ partId: m.id, qty: m.qty });
    for (const s of it.storage) items.push({ partId: s.id, qty: s.qty });
    for (const d of it.monitor) items.push({ partId: d.id, qty: d.qty });

    const offersMap = new Map<string, readonly PricedOffer[]>();
    for (const [id, part] of catalogById.entries()) {
      offersMap.set(id, part.offers);
    }
    const opt = optimizeCart(
      "split",
      items,
      offersMap,
      catalog ? new Date(catalog.generatedAt) : new Date(),
    );

    return {
      count: items.reduce((s, x) => s + x.qty, 0),
      totalInr: opt.totalInr,
      wattageW: evaluation.power.dcPeakW,
    };
  }, [build.items, resolvedBuild, catalogById, catalog]);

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
        if (retailerFilter) {
          const hasStore = part.offers.some(
            (o) => o.retailerId === retailerFilter && o.stock === "in_stock",
          );
          if (!hasStore) return false;
        }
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
        const aRank = a.verdict === "incompatible" ? 1 : 0;
        const bRank = b.verdict === "incompatible" ? 1 : 0;
        if (aRank !== bRank) return aRank - bRank;

        const ap = retailerFilter
          ? a.part.offers.find((o) => o.retailerId === retailerFilter && o.stock === "in_stock")
              ?.priceInr
          : a.part.best?.priceInr;
        const bp = retailerFilter
          ? b.part.offers.find((o) => o.retailerId === retailerFilter && o.stock === "in_stock")
              ?.priceInr
          : b.part.best?.priceInr;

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
    retailerFilter,
    maxPrice,
    searchQuery,
    facetConfig,
    facetValue,
    constraints,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, visibleRows.length);
  const pagedRows = useMemo(
    () => visibleRows.slice(startIndex, endIndex),
    [visibleRows, startIndex, endIndex],
  );
  const pageButtons = useMemo(() => buildPageRange(safePage, totalPages), [safePage, totalPages]);

  const hiddenIncompatibleCount = useMemo(
    () => evaluatedCandidates.filter((c) => c.verdict === "incompatible").length,
    [evaluatedCandidates],
  );

  const hasActiveFilters = Boolean(
    searchQuery || brandFilter || retailerFilter || maxPrice || facetValue || inStockOnly,
  );

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const resetFilters = () => {
    setSearchQuery("");
    setBrandFilter("");
    setRetailerFilter("");
    setMaxPrice("");
    setFacetValue("");
    setInStockOnly(false);
    setCurrentPage(1);
  };

  const handleSelect = (partId: string) => {
    selectPart(category, partId);
    router.push("/build");
  };

  const removeConstraint = (idx: number) => {
    setConstraints((prev) => prev.filter((_, i) => i !== idx));
    setCurrentPage(1);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/build"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to System Builder</span>
            </Link>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
              {isPickMode
                ? `Choose ${CATEGORY_LABELS[category]}`
                : `${CATEGORY_LABELS[category]} Catalog`}
            </h1>
          </div>

          <div className="flex items-center gap-2 font-mono-spec text-xs text-[var(--muted)] tabular-nums">
            <span className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-[var(--text-secondary)]">
              {visibleRows.length.toLocaleString("en-IN")} matching
              {visibleRows.length !== categoryParts.length
                ? ` / ${categoryParts.length.toLocaleString("en-IN")}`
                : ""}
            </span>
          </div>
        </div>

        <nav
          aria-label="Component categories"
          className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-3"
        >
          {PART_CATEGORIES.map((cat) => {
            const active = cat === category;
            return (
              <Link
                key={cat}
                href={`/parts/${cat}${isPickMode ? "?pick=1" : ""}`}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                }`}
              >
                {SHORT_TAB_LABELS[cat]}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="grid gap-5 lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start">
        <aside data-layout-check aria-label="Part filters" className="space-y-4 lg:sticky lg:top-5">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
                <Wrench className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Part List</span>
              </span>
              <Link
                href="/build"
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                View Build
              </Link>
            </div>

            <div className="mt-3">
              <label className="flex cursor-pointer items-start gap-2 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 text-xs text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={compatOnly}
                  onChange={(e) => {
                    userToggledCompatRef.current = true;
                    setCompatOnly(e.target.checked);
                    setCurrentPage(1);
                  }}
                  data-testid="compat-only-toggle"
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
                <span>
                  <span className="font-medium">Compatible only</span>
                  {hiddenIncompatibleCount > 0 && compatOnly ? (
                    <span className="mt-0.5 block font-mono-spec text-[11px] text-[var(--muted)]">
                      {hiddenIncompatibleCount} incompatible hidden
                    </span>
                  ) : null}
                </span>
              </label>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3">
              <div>
                <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
                  Parts
                </div>
                <div className="mt-0.5 font-mono-spec text-sm font-semibold tabular-nums text-[var(--text)]">
                  {buildSummary.count}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--muted)]">
                  Total
                </div>
                <div
                  data-price
                  className="mt-0.5 tabular-nums text-sm font-semibold text-[var(--accent)]"
                >
                  {formatINR(buildSummary.totalInr)}
                </div>
              </div>
              <div className="col-span-2 flex items-center justify-between border-t border-[var(--border)] pt-2">
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)]">
                  <Zap className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                  <span>Est. Wattage</span>
                </span>
                <span className="font-mono-spec text-xs font-semibold tabular-nums text-[var(--text)]">
                  {buildSummary.wattageW} W
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-3.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
                <SlidersHorizontal
                  className="h-3.5 w-3.5 text-[var(--accent)]"
                  aria-hidden="true"
                />
                <span>Filters</span>
              </span>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  data-testid="picker-reset-filters"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              ) : null}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text)]">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => {
                  setInStockOnly(e.target.checked);
                  setCurrentPage(1);
                }}
                data-testid="in-stock-toggle"
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>In stock only</span>
            </label>

            <label className="block space-y-1">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--muted)]">
                <Store className="h-3 w-3" aria-hidden="true" />
                <span>Retailer</span>
              </span>
              <select
                value={retailerFilter}
                onChange={(e) => {
                  setRetailerFilter(e.target.value);
                  setCurrentPage(1);
                }}
                data-testid="picker-retailer-filter"
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
              >
                <option value="">All Indian retailers ({retailersInCat.length})</option>
                {retailersInCat.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.count})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--muted)]">Brand</span>
              <select
                value={brandFilter}
                onChange={(e) => {
                  setBrandFilter(e.target.value);
                  setCurrentPage(1);
                }}
                data-testid="picker-brand-filter"
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
              >
                <option value="">All brands ({brandsInCat.length})</option>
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
                  onChange={(e) => {
                    setFacetValue(e.target.value);
                    setCurrentPage(1);
                  }}
                  data-testid="picker-category-facet"
                  className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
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
                onChange={(e) => {
                  setMaxPrice(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="e.g. 50000"
                data-testid="picker-max-price"
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--text)] placeholder:text-[var(--muted)]"
              />
            </label>
          </div>
        </aside>

        <div ref={listTopRef} className="space-y-3">
          <div
            data-layout-check
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
          >
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label={`Search ${CATEGORY_LABELS[category]}`}
                placeholder={`Search ${SHORT_TAB_LABELS[category]} model, brand, series...`}
                data-testid="picker-search"
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] py-1.5 pr-3 pl-8 text-sm text-[var(--text)] placeholder:text-[var(--muted)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
                <span className="font-medium">Per page</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value) as PageSizeOption);
                    setCurrentPage(1);
                  }}
                  aria-label="Items per page"
                  data-testid="picker-page-size"
                  className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 font-mono-spec text-xs text-[var(--text)]"
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
                <span className="font-medium">Sort</span>
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as PickerSortMode);
                    setCurrentPage(1);
                  }}
                  aria-label="Sort parts"
                  data-testid="picker-sort"
                  className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                >
                  <option value="relevance">Relevance</option>
                  <option value="popularity">Popularity</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                </select>
              </label>
            </div>
          </div>

          {constraints.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {constraints.map((c, idx) => (
                <span
                  key={`${c.field}-${c.op}-${idx}`}
                  data-testid="constraint-chip"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1 font-mono-spec text-xs text-[var(--accent)]"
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

          <section
            data-layout-check
            aria-label={`${CATEGORY_LABELS[category]} list`}
            className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
          >
            <div className="hidden grid-cols-[minmax(0,1.65fr)_150px_104px_142px_84px] gap-3 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)] md:grid">
              <span>Product</span>
              <span>Key Specs</span>
              <span className="text-right">Price</span>
              <span>Retailer</span>
              <span className="text-right">Action</span>
            </div>

            {loading ? (
              <div className="px-4 py-12 text-center text-sm text-[var(--muted)]">
                Loading {CATEGORY_LABELS[category]} catalog...
              </div>
            ) : visibleRows.length === 0 ? (
              <div className="space-y-2 px-4 py-12 text-center">
                <p className="text-sm font-medium text-[var(--text)]">No matching parts found</p>
                <p className="text-xs text-[var(--muted)]">
                  Try clearing a filter, or unchecking{" "}
                  {inStockOnly ? "In stock only" : "Compatible only"}.
                </p>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear all filters</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                <div className="divide-y divide-[var(--border)]">
                  {pagedRows.map(({ part, verdict, issues }) => {
                    const firstError = issues.find((i) => i.severity === "error");
                    const activeOffer = retailerFilter
                      ? (part.offers.find(
                          (o) => o.retailerId === retailerFilter && o.stock === "in_stock",
                        ) ?? part.best)
                      : part.best;
                    const storeName = activeOffer
                      ? (activeCatalog?.retailers[activeOffer.retailerId]?.name ??
                        activeOffer.retailerId)
                      : "Out of stock";
                    const isIncompatible = verdict === "incompatible";
                    const pricePerGb = formatPricePerGb(part, activeOffer?.priceInr);
                    const inStockStores = part.offers.filter((o) => o.stock === "in_stock").length;

                    return (
                      <div
                        key={part.id}
                        data-testid={`picker-row-${part.id}`}
                        data-verdict={verdict}
                        className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)] md:grid-cols-[minmax(0,1.65fr)_150px_104px_142px_84px] md:gap-3 ${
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
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                href={`/parts/${category}/${part.id}`}
                                className="text-sm font-medium leading-snug text-[var(--text)] hover:text-[var(--accent)]"
                              >
                                {part.name}
                              </Link>
                              {isIncompatible ? (
                                <span className="rounded bg-[var(--status-err-bg)] px-1.5 py-0.5 font-mono-spec text-[10px] font-semibold text-[var(--status-err)]">
                                  Incompatible
                                </span>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 font-mono-spec text-[11px] text-[var(--muted)]">
                              <span className="md:hidden">{formatKeySpec(part)}</span>
                              {verdict === "unverified" || part.specConfidence === "unverified" ? (
                                <span className="text-[10px] text-[var(--muted)]">Unverified</span>
                              ) : null}
                              {pricePerGb ? (
                                <span className="text-[10px] text-[var(--text-secondary)]">
                                  {pricePerGb}
                                </span>
                              ) : null}
                              {inStockStores > 1 ? (
                                <span className="text-[10px] text-[var(--status-ok)]">
                                  {inStockStores} stores
                                </span>
                              ) : null}
                            </div>

                            <div className="flex items-center gap-1.5 text-xs text-[var(--muted)] md:hidden">
                              {activeOffer ? (
                                <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                                  <RetailerLogo
                                    retailerId={activeOffer.retailerId}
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

                        {activeOffer ? (
                          <div
                            data-price
                            className="tabular-nums text-right text-sm font-semibold text-[var(--text)] md:order-3"
                          >
                            {formatINR(activeOffer.priceInr)}
                          </div>
                        ) : (
                          <div className="text-right font-mono-spec text-xs text-[var(--muted)] md:order-3">
                            —
                          </div>
                        )}

                        <div className="hidden font-mono-spec text-xs leading-snug text-[var(--muted)] md:order-2 md:block">
                          {formatKeySpec(part)}
                        </div>

                        <div className="hidden min-w-0 text-xs md:order-4 md:block">
                          {activeOffer ? (
                            <span className="inline-flex max-w-full items-center gap-1.5 text-[var(--text-secondary)]">
                              <RetailerLogo
                                retailerId={activeOffer.retailerId}
                                name={storeName}
                                size={18}
                              />
                              <span className="truncate">{storeName}</span>
                            </span>
                          ) : (
                            <span className="rounded bg-[var(--surface-elevated)] px-2 py-0.5 font-mono-spec text-[11px] text-[var(--muted)]">
                              Out of stock
                            </span>
                          )}
                        </div>

                        <div className="col-span-2 flex justify-end md:col-span-1 md:order-5">
                          <button
                            type="button"
                            onClick={() => handleSelect(part.id)}
                            data-testid={`select-part-${part.id}`}
                            className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Add</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <nav
                  aria-label="Pagination"
                  data-testid="picker-pagination"
                  className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3"
                >
                  <div className="font-mono-spec text-xs text-[var(--text-secondary)] tabular-nums">
                    Showing{" "}
                    <span className="font-semibold text-[var(--text)]">
                      {(startIndex + 1).toLocaleString("en-IN")}–{endIndex.toLocaleString("en-IN")}
                    </span>{" "}
                    of{" "}
                    <span className="font-semibold text-[var(--text)]">
                      {visibleRows.length.toLocaleString("en-IN")}
                    </span>
                    <span className="ml-2 text-[var(--muted)]">
                      (Page {safePage} of {totalPages})
                    </span>
                  </div>

                  {totalPages > 1 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => goToPage(1)}
                        disabled={safePage === 1}
                        aria-label="First page"
                        data-testid="pagination-first"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronsLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => goToPage(safePage - 1)}
                        disabled={safePage === 1}
                        aria-label="Previous page"
                        data-testid="pagination-prev"
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Prev</span>
                      </button>

                      {pageButtons.map((item, idx) =>
                        item === "ellipsis" ? (
                          <span
                            key={`ellipsis-${idx}`}
                            aria-hidden="true"
                            className="px-1.5 font-mono-spec text-xs text-[var(--muted)]"
                          >
                            …
                          </span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            onClick={() => goToPage(item)}
                            aria-current={item === safePage ? "page" : undefined}
                            data-testid={`pagination-page-${item}`}
                            className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2 font-mono-spec text-xs font-medium tabular-nums transition-colors ${
                              item === safePage
                                ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-[var(--accent-fg)]"
                                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            }`}
                          >
                            {item}
                          </button>
                        ),
                      )}

                      <button
                        type="button"
                        onClick={() => goToPage(safePage + 1)}
                        disabled={safePage === totalPages}
                        aria-label="Next page"
                        data-testid="pagination-next"
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <span className="hidden sm:inline">Next</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => goToPage(totalPages)}
                        disabled={safePage === totalPages}
                        aria-label="Last page"
                        data-testid="pagination-last"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronsRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                </nav>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
