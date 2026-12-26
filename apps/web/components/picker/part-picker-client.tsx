"use client";

import {
  type Constraint,
  deserializeConstraint,
  evaluateBuild,
  filterCompatibleParts,
  resolveBuild,
} from "@rig/engine";
import { type CartItem, optimizeCart, type PricedOffer } from "@rig/pricing";
import {
  type BuildV1,
  CATEGORY_LABELS,
  createEmptyBuild,
  formatINR,
  PART_CATEGORIES,
  type PartCategory,
} from "@rig/schema";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Store,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { DualRangeSlider } from "@/components/picker/range-slider";
import { ProductThumb, RetailerLogo } from "@/components/ui/media-badges";
import {
  prefetchBuildCategories,
  prefetchCategoryCatalog,
  useCatalog,
  useCategoryCatalog,
} from "@/lib/catalog-client";
import type { CatalogSnapshotPart } from "@/lib/catalog-types";
import {
  computeFirstWordLatencyNs,
  computePartRating,
  computePricePerGbInr,
  formatConstraintChip,
  formatFirstWordLatency,
  formatKeySpec,
  formatPricePerGb,
  partMatchesConstraint,
} from "@/lib/format-spec";
import { extractStorageInterface, getCategoryFilterSchema } from "@/lib/picker-filters";
import { hasAnySelectedParts, useBuildStore } from "@/lib/store";
import { useStickyViewportHeight } from "@/lib/use-sticky-viewport-height";

type PickerSortMode =
  | "relevance"
  | "popularity"
  | "rating_desc"
  | "price_asc"
  | "price_desc"
  | "price_per_gb_asc"
  | "fwl_asc";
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

function getFacetValues(category: PartCategory): {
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
        options: [
          "M.2 PCIe 5.0 X4",
          "M.2 PCIe 4.0 X4",
          "M.2 PCIe 3.0 X4",
          "M.2 SATA",
          "SATA 6.0 Gb/s",
        ],
        extract: extractStorageInterface,
      };
    default:
      return null;
  }
}

function CompactRating({ score, title }: { score: number; title: string }) {
  return (
    <span
      role="img"
      title={title}
      className="inline-flex items-center gap-1 whitespace-nowrap font-mono-spec text-xs font-medium tabular-nums text-[var(--text)]"
      aria-label={`Rated ${score.toFixed(1)} out of 5`}
    >
      <Star
        className="h-3.5 w-3.5 shrink-0 fill-current text-[var(--status-warn)]"
        aria-hidden="true"
      />
      <span>{score.toFixed(1)}</span>
    </span>
  );
}

const EMPTY_SSR_BUILD: BuildV1 = createEmptyBuild();

export function PartPickerClient({ category }: { category: PartCategory }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const storeBuild = useBuildStore((s) => s.build);
  const build = mounted ? storeBuild : EMPTY_SSR_BUILD;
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
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [selectedRetailers, setSelectedRetailers] = useState<string[]>([]);
  const [showAllBrands, setShowAllBrands] = useState(false);
  const [showAllRetailers, setShowAllRetailers] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [priceRange, setPriceRange] = useState<[number, number] | null>(null);
  const [maxPriceInput, setMaxPriceInput] = useState("");
  const [minStars, setMinStars] = useState<number>(0);
  const [facetValue, setFacetValue] = useState("");
  const [checkboxFilters, setCheckboxFilters] = useState<Record<string, string[]>>({});
  const [rangeFilters, setRangeFilters] = useState<Record<string, [number, number]>>({});
  const [sortBy, setSortBy] = useState<PickerSortMode>("relevance");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(50);
  const userToggledCompatRef = useRef(false);
  const listTopRef = useRef<HTMLDivElement>(null);
  const filterRailRef = useRef<HTMLElement>(null);
  useStickyViewportHeight(filterRailRef);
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
    setSelectedBrands([]);
    setSelectedRetailers([]);
    setPriceRange(null);
    setMaxPriceInput("");
    setMinStars(0);
    setCheckboxFilters({});
    setRangeFilters({});
    setSearchQuery("");
    setShowAllBrands(false);
    setShowAllRetailers(false);
    setExpandedGroups({});
    setCurrentPage(1);
    setSortBy((prev) => {
      if (prev === "fwl_asc" && category !== "memory") return "relevance";
      if (prev === "price_per_gb_asc" && category !== "memory" && category !== "storage") {
        return "relevance";
      }
      return prev;
    });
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

  const filterSchema = useMemo(() => getCategoryFilterSchema(category), [category]);
  const facetConfig = useMemo(() => getFacetValues(category), [category]);

  const priceBounds = useMemo<[number, number]>(() => {
    const prices = categoryParts
      .map((p) => p.best?.priceInr)
      .filter((v): v is number => typeof v === "number" && v > 0)
      .sort((a, b) => a - b);
    if (prices.length === 0) return [0, 100_000];
    const rawMin = prices[0] ?? 0;
    const rawMax = prices[prices.length - 1] ?? 100_000;
    const min = Math.floor(rawMin / 500) * 500;
    // Cap absurd retailer placeholder prices (e.g. ₹10,00,000) so the slider stays usable
    const cappedMax =
      prices.length >= 20
        ? Math.min(
            rawMax,
            (prices[Math.min(prices.length - 1, Math.floor(prices.length * 0.99))] ?? rawMax) *
              1.15,
          )
        : rawMax;
    const max = Math.ceil(cappedMax / 500) * 500;
    return [min, Math.max(min + 500, max)];
  }, [categoryParts]);

  const sliderBounds = useMemo(() => {
    const out: Record<string, [number, number]> = {};
    for (const def of filterSchema.rangeSliders) {
      const vals = categoryParts
        .map((p) => def.extract(p))
        .filter((v): v is number => v !== null && Number.isFinite(v));
      if (vals.length >= 2) {
        const min = Math.floor(Math.min(...vals) / def.step) * def.step;
        const max = Math.ceil(Math.max(...vals) / def.step) * def.step;
        if (max > min) out[def.id] = [min, max];
      }
    }
    return out;
  }, [categoryParts, filterSchema.rangeSliders]);

  const checkboxOptions = useMemo(() => {
    const parseModulesSortKey = (val: string): [number, number] | null => {
      const m = val.match(/^(\d+)\s*[×x]\s*(\d+)\s*GB$/i);
      return m?.[1] && m[2] ? [Number(m[1]), Number(m[2])] : null;
    };
    const parseCapacityGb = (val: string): number | null => {
      if (val === "<500GB") return 250;
      const tb = val.match(/^(\d+)\s*TB\+?/i);
      if (tb?.[1]) return Number(tb[1]) * 1000;
      const gb = val.match(/^(\d+)\s*GB/i);
      if (gb?.[1]) return Number(gb[1]);
      return null;
    };
    const parseLeadingNumber = (val: string): number | null => {
      const m = val.match(/^(\d+(?:\.\d+)?)\s*(?:GB|mm|W|Hz)/i);
      return m?.[1] ? Number(m[1]) : null;
    };
    const EFFICIENCY_ORDER = [
      "80+ White",
      "80+ Bronze",
      "80+ Silver",
      "80+ Gold",
      "80+ Platinum",
      "80+ Titanium",
    ];
    const FORM_FACTOR_ORDER = ["Mini-ITX", "mATX", "ATX", "E-ATX"];

    const out: Record<string, Array<{ value: string; count: number }>> = {};
    for (const grp of filterSchema.checkboxGroups) {
      const counts = new Map<string, number>();
      for (const p of categoryParts) {
        const seen = new Set<string>();
        for (const v of grp.extract(p)) {
          if (!seen.has(v)) {
            seen.add(v);
            counts.set(v, (counts.get(v) ?? 0) + 1);
          }
        }
      }
      const entries = [...counts.entries()].map(([value, count]) => ({ value, count }));
      if (grp.sortOrder && grp.sortOrder.length > 0) {
        const orderMap = new Map(grp.sortOrder.map((v, idx) => [v, idx]));
        entries.sort((a, b) => {
          const ai = orderMap.get(a.value) ?? Number.MAX_SAFE_INTEGER;
          const bi = orderMap.get(b.value) ?? Number.MAX_SAFE_INTEGER;
          if (ai !== bi) return ai - bi;
          return b.count - a.count || a.value.localeCompare(b.value);
        });
      } else {
        entries.sort((a, b) => {
          if (grp.id === "mem_modules") {
            const ka = parseModulesSortKey(a.value);
            const kb = parseModulesSortKey(b.value);
            if (ka && kb) {
              if (ka[0] !== kb[0]) return ka[0] - kb[0];
              if (ka[1] !== kb[1]) return ka[1] - kb[1];
            }
          }
          if (grp.id === "mem_speed_preset") {
            const ma = a.value.match(/^DDR(\d)-(\d+)$/i);
            const mb = b.value.match(/^DDR(\d)-(\d+)$/i);
            if (ma?.[1] && ma[2] && mb?.[1] && mb[2]) {
              const ga = Number(ma[1]);
              const gb = Number(mb[1]);
              if (ga !== gb) return ga - gb;
              return Number(ma[2]) - Number(mb[2]);
            }
          }
          if (grp.id === "mem_type") {
            return a.value.localeCompare(b.value);
          }
          if (grp.id === "sto_cap") {
            const ca = parseCapacityGb(a.value);
            const cb = parseCapacityGb(b.value);
            if (ca !== null && cb !== null && ca !== cb) return ca - cb;
          }
          if (grp.id === "gpu_vram" || grp.id === "cooler_rad") {
            const na = parseLeadingNumber(a.value);
            const nb = parseLeadingNumber(b.value);
            if (na !== null && nb !== null && na !== nb) return na - nb;
          }
          if (grp.id === "psu_eff") {
            const ia = EFFICIENCY_ORDER.indexOf(a.value);
            const ib = EFFICIENCY_ORDER.indexOf(b.value);
            if (ia !== -1 && ib !== -1 && ia !== ib) return ia - ib;
          }
          if (grp.id === "mobo_ff" || grp.id === "case_ff") {
            const ia = FORM_FACTOR_ORDER.indexOf(a.value);
            const ib = FORM_FACTOR_ORDER.indexOf(b.value);
            if (ia !== -1 && ib !== -1 && ia !== ib) return ia - ib;
          }
          return b.count - a.count || a.value.localeCompare(b.value);
        });
      }
      out[grp.id] = entries;
    }
    return out;
  }, [categoryParts, filterSchema.checkboxGroups]);

  const brandsInCat = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; count: number }>();
    for (const p of categoryParts) {
      const ex = counts.get(p.brandId);
      if (ex) ex.count += 1;
      else counts.set(p.brandId, { id: p.brandId, name: p.brand, count: 1 });
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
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

  const ratingCounts = useMemo(() => {
    const counts = { 5: 0, 4: 0, 3: 0 };
    for (const p of categoryParts) {
      const r = computePartRating(p);
      if (r.stars >= 5) counts[5] += 1;
      if (r.stars >= 4) counts[4] += 1;
      if (r.stars >= 3) counts[3] += 1;
    }
    return counts;
  }, [categoryParts]);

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

  // Silently warm remaining categories into RAM + IndexedDB while idle so switching tabs is instant
  useEffect(() => {
    if (loading) return;
    const others = PART_CATEGORIES.filter((c) => c !== category);
    prefetchBuildCategories(others);
  }, [category, loading]);

  const evaluatedCandidates = useMemo(() => {
    return filterCompatibleParts(resolvedBuild, category, categoryParts).map((item) => {
      const part = item.part;
      const rating = computePartRating(part);
      const priceByRetailer = new Map<string, number>();
      let inStockCount = 0;
      for (const o of part.offers) {
        if (o.stock === "in_stock") {
          inStockCount += 1;
          const prev = priceByRetailer.get(o.retailerId);
          if (prev === undefined || o.priceInr < prev) {
            priceByRetailer.set(o.retailerId, o.priceInr);
          }
        }
      }
      const groupVals: Record<string, string[]> = {};
      for (const grp of filterSchema.checkboxGroups) {
        groupVals[grp.id] = grp.extract(part);
      }
      const rangeVals: Record<string, number | null> = {};
      for (const def of filterSchema.rangeSliders) {
        rangeVals[def.id] = def.extract(part);
      }
      const facetVals = facetConfig ? facetConfig.extract(part) : [];
      const fwlNs = computeFirstWordLatencyNs(part) ?? Number.POSITIVE_INFINITY;
      return {
        ...item,
        rating,
        searchLower: `${part.brand} ${part.name} ${part.series ?? ""}`.toLowerCase(),
        bestPrice: part.best?.priceInr,
        inStockCount,
        offerCount: part.offers.length,
        releaseYear: part.releaseYear ?? 0,
        priceByRetailer,
        facetVals,
        groupVals,
        rangeVals,
        fwlNs,
      };
    });
  }, [resolvedBuild, category, categoryParts, filterSchema, facetConfig]);

  const effectivePriceRange: [number, number] = priceRange ?? priceBounds;
  const deferredSearch = useDeferredValue(searchQuery);
  const deferredPriceRange = useDeferredValue(priceRange);
  const deferredMaxPriceInput = useDeferredValue(maxPriceInput);
  const deferredRangeFilters = useDeferredValue(rangeFilters);

  const visibleRows = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const maxPInput = deferredMaxPriceInput ? Number(deferredMaxPriceInput) : null;
    const isPriceSliderFiltered =
      deferredPriceRange !== null &&
      (deferredPriceRange[0] > priceBounds[0] || deferredPriceRange[1] < priceBounds[1]);
    const brandSet = selectedBrands.length > 0 ? new Set(selectedBrands) : null;
    const hasRetailerFilter = selectedRetailers.length > 0;
    const activeCheckboxEntries: Array<[string, Set<string>]> = [];
    for (const grp of filterSchema.checkboxGroups) {
      const chosen = checkboxFilters[grp.id];
      if (chosen && chosen.length > 0) {
        activeCheckboxEntries.push([grp.id, new Set(chosen)]);
      }
    }
    const activeRangeEntries: Array<[string, number, number]> = [];
    for (const def of filterSchema.rangeSliders) {
      const activeRange = deferredRangeFilters[def.id];
      const bounds = sliderBounds[def.id];
      if (activeRange && bounds && (activeRange[0] > bounds[0] || activeRange[1] < bounds[1])) {
        activeRangeEntries.push([def.id, activeRange[0], activeRange[1]]);
      }
    }

    const matched: Array<{
      item: (typeof evaluatedCandidates)[number];
      price: number | undefined;
      pricePerGb: number;
    }> = [];

    for (const item of evaluatedCandidates) {
      if (compatOnly && item.verdict === "incompatible") continue;
      if (inStockOnly && item.bestPrice === undefined) continue;
      if (brandSet && !brandSet.has(item.part.brandId)) continue;

      let price = item.bestPrice;
      if (hasRetailerFilter) {
        let minStorePrice = Number.POSITIVE_INFINITY;
        for (const rId of selectedRetailers) {
          const rp = item.priceByRetailer.get(rId);
          if (rp !== undefined && rp < minStorePrice) {
            minStorePrice = rp;
          }
        }
        if (minStorePrice === Number.POSITIVE_INFINITY) continue;
        price = minStorePrice;
      }

      if (isPriceSliderFiltered && deferredPriceRange) {
        if (price === undefined || price < deferredPriceRange[0]) continue;
        if (deferredPriceRange[1] < priceBounds[1] && price > deferredPriceRange[1]) continue;
      }

      if (maxPInput !== null && Number.isFinite(maxPInput)) {
        if ((price ?? Number.POSITIVE_INFINITY) > maxPInput) continue;
      }

      if (minStars > 0 && item.rating.stars < minStars) continue;
      if (q && !item.searchLower.includes(q)) continue;
      if (facetValue && !item.facetVals.includes(facetValue)) continue;

      let ok = true;
      for (const [grpId, chosenSet] of activeCheckboxEntries) {
        const vals = item.groupVals[grpId];
        if (!vals?.some((v) => chosenSet.has(v))) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      for (const [defId, lo, hi] of activeRangeEntries) {
        const val = item.rangeVals[defId];
        if (val === null || val === undefined || val < lo || val > hi) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      if (constraints.length > 0) {
        for (const c of constraints) {
          if (!partMatchesConstraint(item.part, c)) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
      }

      const pricePerGb =
        sortBy === "price_per_gb_asc"
          ? (computePricePerGbInr(item.part, price) ?? Number.POSITIVE_INFINITY)
          : 0;
      matched.push({ item, price, pricePerGb });
    }

    matched.sort((a, b) => {
      const aRank = a.item.verdict === "incompatible" ? 1 : 0;
      const bRank = b.item.verdict === "incompatible" ? 1 : 0;
      if (aRank !== bRank) return aRank - bRank;

      const ap = a.price;
      const bp = b.price;

      if (sortBy === "rating_desc") {
        if (a.item.rating.score !== b.item.rating.score) {
          return b.item.rating.score - a.item.rating.score;
        }
        const apVal = ap ?? Number.POSITIVE_INFINITY;
        const bpVal = bp ?? Number.POSITIVE_INFINITY;
        if (apVal !== bpVal) return apVal - bpVal;
        return a.item.part.name.localeCompare(b.item.part.name);
      }

      if (sortBy === "fwl_asc") {
        if (a.item.fwlNs !== b.item.fwlNs) return a.item.fwlNs - b.item.fwlNs;
        const apVal = ap ?? Number.POSITIVE_INFINITY;
        const bpVal = bp ?? Number.POSITIVE_INFINITY;
        if (apVal !== bpVal) return apVal - bpVal;
        return a.item.part.name.localeCompare(b.item.part.name);
      }

      if (sortBy === "price_per_gb_asc") {
        if (a.pricePerGb !== b.pricePerGb) return a.pricePerGb - b.pricePerGb;
        const apVal = ap ?? Number.POSITIVE_INFINITY;
        const bpVal = bp ?? Number.POSITIVE_INFINITY;
        if (apVal !== bpVal) return apVal - bpVal;
        return a.item.part.name.localeCompare(b.item.part.name);
      }

      if (sortBy === "popularity") {
        if (a.item.inStockCount !== b.item.inStockCount) {
          return b.item.inStockCount - a.item.inStockCount;
        }
        if (a.item.offerCount !== b.item.offerCount) {
          return b.item.offerCount - a.item.offerCount;
        }
        if (a.item.releaseYear !== b.item.releaseYear) {
          return b.item.releaseYear - a.item.releaseYear;
        }
        return a.item.part.name.localeCompare(b.item.part.name);
      }

      if (sortBy === "price_desc") {
        if (ap !== undefined && bp === undefined) return -1;
        if (ap === undefined && bp !== undefined) return 1;
        if (ap !== undefined && bp !== undefined && ap !== bp) return bp - ap;
        return a.item.part.name.localeCompare(b.item.part.name);
      }

      const apVal = ap ?? Number.POSITIVE_INFINITY;
      const bpVal = bp ?? Number.POSITIVE_INFINITY;
      if (apVal !== bpVal) return apVal - bpVal;
      return a.item.part.name.localeCompare(b.item.part.name);
    });

    return matched.map((m) => m.item);
  }, [
    evaluatedCandidates,
    compatOnly,
    inStockOnly,
    selectedBrands,
    selectedRetailers,
    deferredPriceRange,
    priceBounds,
    deferredMaxPriceInput,
    minStars,
    deferredSearch,
    facetValue,
    filterSchema,
    checkboxFilters,
    deferredRangeFilters,
    sliderBounds,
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

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (searchQuery) n += 1;
    if (selectedBrands.length > 0) n += 1;
    if (selectedRetailers.length > 0) n += 1;
    if (maxPriceInput) n += 1;
    if (priceRange && (priceRange[0] > priceBounds[0] || priceRange[1] < priceBounds[1])) n += 1;
    if (minStars > 0) n += 1;
    if (facetValue) n += 1;
    if (inStockOnly) n += 1;
    for (const v of Object.values(checkboxFilters)) {
      if (v.length > 0) n += 1;
    }
    for (const [k, rng] of Object.entries(rangeFilters)) {
      const b = sliderBounds[k];
      if (b && (rng[0] > b[0] || rng[1] < b[1])) n += 1;
    }
    return n;
  }, [
    searchQuery,
    selectedBrands,
    selectedRetailers,
    maxPriceInput,
    priceRange,
    priceBounds,
    minStars,
    facetValue,
    inStockOnly,
    checkboxFilters,
    rangeFilters,
    sliderBounds,
  ]);

  const toggleMulti = (setter: React.Dispatch<React.SetStateAction<string[]>>, val: string) => {
    setter((prev) => (prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]));
    setCurrentPage(1);
  };

  const toggleGroupCheckbox = (groupId: string, val: string) => {
    setCheckboxFilters((prev) => {
      const curr = prev[groupId] ?? [];
      const next = curr.includes(val) ? curr.filter((x) => x !== val) : [...curr, val];
      return { ...prev, [groupId]: next };
    });
    setCurrentPage(1);
  };

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedBrands([]);
    setSelectedRetailers([]);
    setPriceRange(null);
    setMaxPriceInput("");
    setMinStars(0);
    setFacetValue("");
    setCheckboxFilters({});
    setRangeFilters({});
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

  const isMemory = category === "memory";
  const displayedBrands = showAllBrands ? brandsInCat : brandsInCat.slice(0, 7);
  const displayedRetailers = showAllRetailers ? retailersInCat : retailersInCat.slice(0, 6);

  return (
    <div className="space-y-5">
      {/* Top Workbench Header + Inline Active Build Dock (Replaces PCPartPicker left-top Part List box) */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              href="/build"
              prefetch={true}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Workbench</span>
            </Link>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
                {isPickMode
                  ? `Select ${CATEGORY_LABELS[category]}`
                  : `${CATEGORY_LABELS[category]} Catalog`}
              </h1>
              <span className="font-mono-spec text-xs text-[var(--muted)] tabular-nums">
                {visibleRows.length.toLocaleString("en-IN")} matching
                {visibleRows.length !== categoryParts.length
                  ? ` / ${categoryParts.length.toLocaleString("en-IN")}`
                  : ""}
              </span>
            </div>
          </div>

          {/* Inline Active Build Dock + Compatible-Only Toggle */}
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--text)]">
              <input
                type="checkbox"
                checked={compatOnly}
                onChange={(e) => {
                  userToggledCompatRef.current = true;
                  setCompatOnly(e.target.checked);
                  setCurrentPage(1);
                }}
                data-testid="compat-only-toggle"
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              <span>
                Compatible only
                {hiddenIncompatibleCount > 0 && compatOnly ? (
                  <span className="ml-1 font-mono-spec text-[11px] text-[var(--muted)]">
                    ({hiddenIncompatibleCount} hidden)
                  </span>
                ) : null}
              </span>
            </label>

            <Link
              href="/build"
              className="inline-flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-xs transition-colors hover:border-[var(--accent)]"
            >
              <span className="inline-flex items-center gap-1 text-[var(--muted)]">
                <Wrench className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span className="font-mono-spec font-semibold text-[var(--text)]">
                  {buildSummary.count}
                </span>
              </span>
              <span
                data-price
                className="font-mono-spec font-semibold tabular-nums text-[var(--accent)]"
              >
                {formatINR(buildSummary.totalInr)}
              </span>
              <span className="hidden items-center gap-1 font-mono-spec text-[11px] text-[var(--telemetry)] sm:inline-flex">
                <Zap className="h-3 w-3" aria-hidden="true" />
                <span>{buildSummary.wattageW}W</span>
              </span>
            </Link>
          </div>
        </div>

        <nav
          aria-label="Component categories"
          className="mt-4 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-3"
        >
          {PART_CATEGORIES.map((cat) => {
            const active = cat === category;
            return (
              <Link
                key={cat}
                href={`/parts/${cat}${isPickMode ? "?pick=1" : ""}`}
                prefetch={true}
                onMouseEnter={() => prefetchCategoryCatalog(cat)}
                onFocus={() => prefetchCategoryCatalog(cat)}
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

      {/* Flipped 2-Column Workbench: Product List on LEFT, Scrollable Filter Rail on RIGHT */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_272px] lg:items-start">
        <aside
          ref={filterRailRef}
          data-layout-check
          aria-label="Part filters"
          className="order-2 lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100vh-2rem)] lg:flex-col"
        >
          {/* Rich Scrollable Filter Rail */}
          <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:min-h-0">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
                <SlidersHorizontal
                  className="h-3.5 w-3.5 text-[var(--accent)]"
                  aria-hidden="true"
                />
                <span>Filters</span>
                {activeFilterCount > 0 ? (
                  <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.2 font-mono-spec text-[10px] text-[var(--accent)]">
                    {activeFilterCount}
                  </span>
                ) : null}
              </span>
              {activeFilterCount > 0 ? (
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

            <div
              data-testid="filter-rail-scroll"
              className="rig-scroll divide-y divide-[var(--border)] lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain"
            >
              {/* Price Range Slider + Max Price Input + In Stock */}
              <div className="space-y-3 p-4">
                <DualRangeSlider
                  label="Price Range (INR)"
                  min={priceBounds[0]}
                  max={priceBounds[1]}
                  step={500}
                  value={effectivePriceRange}
                  onChange={(next) => {
                    setPriceRange(next);
                    setCurrentPage(1);
                  }}
                  formatValue={(v) => formatINR(v)}
                  testIdPrefix="picker-price-slider"
                />

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--muted)]">
                    Exact Max Price (INR)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={maxPriceInput}
                    onChange={(e) => {
                      setMaxPriceInput(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="e.g. 50000"
                    data-testid="picker-max-price"
                    className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs tabular-nums text-[var(--text)] placeholder:text-[var(--muted)]"
                  />
                </label>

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
              </div>

              {/* Star Rating Filter */}
              <details open className="group p-4">
                <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  <span>Rating</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--muted)] transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-2.5 space-y-1.5 text-xs">
                  {[
                    { min: 0, label: "All ratings", count: categoryParts.length },
                    { min: 5, label: "5 stars", count: ratingCounts[5] },
                    { min: 4, label: "4+ stars", count: ratingCounts[4] },
                    { min: 3, label: "3+ stars", count: ratingCounts[3] },
                  ].map((opt) => (
                    <label
                      key={opt.min}
                      className="flex cursor-pointer items-center justify-between gap-2 text-[var(--text)]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <input
                          type="radio"
                          name="picker-rating-filter"
                          checked={minStars === opt.min}
                          onChange={() => {
                            setMinStars(opt.min);
                            setCurrentPage(1);
                          }}
                          data-testid={`picker-rating-${opt.min}`}
                          className="h-3.5 w-3.5 accent-[var(--accent)]"
                        />
                        {opt.min === 0 ? (
                          <span>All</span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-[var(--status-warn)]">
                            {[1, 2, 3, 4, 5].map((i) => (
                              <Star
                                key={i}
                                className={`h-3 w-3 ${
                                  i <= opt.min ? "fill-current" : "text-[var(--border-strong)]"
                                }`}
                                aria-hidden="true"
                              />
                            ))}
                            {opt.min < 5 ? (
                              <span className="ml-0.5 text-[11px] text-[var(--muted)]">
                                &amp; up
                              </span>
                            ) : null}
                          </span>
                        )}
                      </span>
                      <span className="font-mono-spec text-[11px] text-[var(--muted)] tabular-nums">
                        {opt.count}
                      </span>
                    </label>
                  ))}
                  <p className="pt-1 text-[10px] leading-snug text-[var(--muted)]">
                    RigCraft Score reflects hardware specs, latency/tier &amp; Indian store stock.
                  </p>
                </div>
              </details>

              {/* Quick Facet (kept for keyboard & E2E compatibility) */}
              {facetConfig ? (
                <div className="p-4">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Quick {facetConfig.label}
                    </span>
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
                </div>
              ) : null}

              {/* Dynamic Category Range Sliders (Speed, FWL, CAS Latency, Core Count, Wattage, etc.) */}
              {filterSchema.rangeSliders.map((def) => {
                const bounds = sliderBounds[def.id];
                if (!bounds) return null;
                const currentVal = rangeFilters[def.id] ?? bounds;
                return (
                  <div key={def.id} className="p-4">
                    <DualRangeSlider
                      label={def.label}
                      min={bounds[0]}
                      max={bounds[1]}
                      step={def.step}
                      value={currentVal}
                      onChange={(next) => {
                        setRangeFilters((prev) => ({ ...prev, [def.id]: next }));
                        setCurrentPage(1);
                      }}
                      formatValue={def.format}
                      testIdPrefix={`slider-${def.id}`}
                    />
                  </div>
                );
              })}

              {/* Dynamic Category Multi-Select Checkbox Groups (Type, Modules, Form Factor, Socket, etc.) */}
              {filterSchema.checkboxGroups.map((grp) => {
                const opts = checkboxOptions[grp.id] ?? [];
                if (opts.length === 0) return null;
                const activeVals = checkboxFilters[grp.id] ?? [];
                const isOpen =
                  expandedGroups[grp.id] ?? (grp.defaultOpen !== false || activeVals.length > 0);
                return (
                  <details
                    key={`${category}-${grp.id}`}
                    open={isOpen}
                    onToggle={(e) => {
                      const nextOpen = (e.currentTarget as HTMLDetailsElement).open;
                      setExpandedGroups((prev) =>
                        prev[grp.id] === nextOpen ? prev : { ...prev, [grp.id]: nextOpen },
                      );
                    }}
                    className="group p-4"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      <span>
                        {grp.label}
                        {activeVals.length > 0 ? ` (${activeVals.length})` : ""}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-[var(--muted)] transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {opts.map((opt) => (
                        <label
                          key={opt.value}
                          className="flex cursor-pointer items-center justify-between gap-2 text-[var(--text)]"
                        >
                          <span className="inline-flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={activeVals.includes(opt.value)}
                              onChange={() => toggleGroupCheckbox(grp.id, opt.value)}
                              data-testid={`filter-${grp.id}-${opt.value}`}
                              className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                            />
                            <span className="truncate">{opt.value}</span>
                          </span>
                          <span className="font-mono-spec text-[11px] text-[var(--muted)] tabular-nums">
                            {opt.count}
                          </span>
                        </label>
                      ))}
                    </div>
                  </details>
                );
              })}

              {/* Manufacturer (Brand) Multi-Select */}
              <details open className="group p-4">
                <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  <span>
                    Manufacturer
                    {selectedBrands.length > 0 ? ` (${selectedBrands.length})` : ""}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--muted)] transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-2.5 space-y-1.5 text-xs">
                  {displayedBrands.map((b) => (
                    <label
                      key={b.id}
                      className="flex cursor-pointer items-center justify-between gap-2 text-[var(--text)]"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedBrands.includes(b.id)}
                          onChange={() => toggleMulti(setSelectedBrands, b.id)}
                          data-testid={`brand-checkbox-${b.id}`}
                          className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                        />
                        <span className="truncate">{b.name}</span>
                      </span>
                      <span className="font-mono-spec text-[11px] text-[var(--muted)] tabular-nums">
                        {b.count}
                      </span>
                    </label>
                  ))}
                  {brandsInCat.length > 7 ? (
                    <button
                      type="button"
                      onClick={() => setShowAllBrands((v) => !v)}
                      className="pt-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
                    >
                      {showAllBrands
                        ? "Show fewer"
                        : `Show all ${brandsInCat.length} manufacturers`}
                    </button>
                  ) : null}
                </div>
              </details>

              {/* Indian Retailers Multi-Select */}
              <details open className="group p-4">
                <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <Store className="h-3 w-3" aria-hidden="true" />
                    <span>
                      Merchants
                      {selectedRetailers.length > 0 ? ` (${selectedRetailers.length})` : ""}
                    </span>
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--muted)] transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-2.5 space-y-1.5 text-xs">
                  {displayedRetailers.map((r) => (
                    <label
                      key={r.id}
                      className="flex cursor-pointer items-center justify-between gap-2 text-[var(--text)]"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={selectedRetailers.includes(r.id)}
                          onChange={() => toggleMulti(setSelectedRetailers, r.id)}
                          data-testid={`retailer-checkbox-${r.id}`}
                          className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                        />
                        <RetailerLogo retailerId={r.id} name={r.name} size={14} />
                        <span className="truncate">{r.name}</span>
                      </span>
                      <span className="font-mono-spec text-[11px] text-[var(--muted)] tabular-nums">
                        {r.count}
                      </span>
                    </label>
                  ))}
                  {retailersInCat.length > 6 ? (
                    <button
                      type="button"
                      onClick={() => setShowAllRetailers((v) => !v)}
                      className="pt-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
                    >
                      {showAllRetailers ? "Show fewer" : `Show all ${retailersInCat.length} stores`}
                    </button>
                  ) : null}
                </div>
              </details>
            </div>
          </div>
        </aside>

        <div ref={listTopRef} className="order-1 min-w-0 space-y-3">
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
                  <option value="rating_desc">Rating: High to Low</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  {isMemory || category === "storage" ? (
                    <option value="price_per_gb_asc">Price / GB: Low to High</option>
                  ) : null}
                  {isMemory ? <option value="fwl_asc">First Word Latency: Fastest</option> : null}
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
            {isMemory ? (
              <div className="hidden grid-cols-[minmax(0,1fr)_116px_64px_50px_54px_126px_70px] gap-3 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)] xl:grid">
                <span>Product</span>
                <span>Speed / Kit</span>
                <span title="First Word Latency = (CAS Latency × 2000) / Speed">FWL</span>
                <span>CAS</span>
                <span>Rating</span>
                <span className="text-right">Price / Store</span>
                <span className="text-right">Action</span>
              </div>
            ) : (
              <div className="hidden grid-cols-[minmax(0,1fr)_168px_54px_128px_70px] gap-3 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)] md:grid">
                <span>Product</span>
                <span>Key Specs</span>
                <span>Rating</span>
                <span className="text-right">Price / Store</span>
                <span className="text-right">Action</span>
              </div>
            )}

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
                {activeFilterCount > 0 ? (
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
                  {pagedRows.map(({ part, verdict, issues, rating }) => {
                    const firstError = issues.find((i) => i.severity === "error");
                    const activeOffer =
                      selectedRetailers.length > 0
                        ? (part.offers
                            .filter(
                              (o) =>
                                selectedRetailers.includes(o.retailerId) && o.stock === "in_stock",
                            )
                            .sort((a, b) => a.priceInr - b.priceInr)[0] ?? part.best)
                        : part.best;
                    const storeName = activeOffer
                      ? (activeCatalog?.retailers[activeOffer.retailerId]?.name ??
                        activeOffer.retailerId)
                      : "Out of stock";
                    const isIncompatible = verdict === "incompatible";
                    const pricePerGb = formatPricePerGb(part, activeOffer?.priceInr);
                    const inStockStores = part.offers.filter((o) => o.stock === "in_stock").length;

                    if (isMemory && part.category === "memory") {
                      const speedText =
                        part.specs.type && part.specs.speed_mt_s
                          ? `${part.specs.type}-${part.specs.speed_mt_s}`
                          : (part.specs.type ?? "—");
                      const modText =
                        part.specs.modules && part.specs.module_gb
                          ? `${part.specs.modules} × ${part.specs.module_gb}GB`
                          : "—";
                      const fwlNs = computeFirstWordLatencyNs(part);
                      const fwlText = formatFirstWordLatency(part);
                      const clText = part.specs.cas_latency ? `CL${part.specs.cas_latency}` : "—";

                      return (
                        <div
                          key={part.id}
                          data-testid={`picker-row-${part.id}`}
                          data-verdict={verdict}
                          className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)] xl:grid-cols-[minmax(0,1fr)_116px_64px_50px_54px_126px_70px] xl:gap-3 ${
                            isIncompatible ? "opacity-60" : ""
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3 overflow-hidden">
                            <ProductThumb
                              partId={part.id}
                              name={part.name}
                              category={part.category}
                              imageUrl={part.imageUrl}
                              size="md"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5 overflow-hidden">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Link
                                  href={`/parts/${category}/${part.id}`}
                                  className="break-words [overflow-wrap:anywhere] text-sm font-medium leading-snug text-[var(--text)] hover:text-[var(--accent)]"
                                >
                                  {part.name}
                                </Link>
                                {isIncompatible ? (
                                  <span className="shrink-0 rounded bg-[var(--status-err-bg)] px-1.5 py-0.5 font-mono-spec text-[10px] font-semibold text-[var(--status-err)]">
                                    Incompatible
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-spec text-[10px] text-[var(--muted)]">
                                <span className="xl:hidden">
                                  {[
                                    speedText !== "—" ? speedText : null,
                                    modText !== "—" ? modText : null,
                                    fwlText !== "—" ? `FWL ${fwlText}` : null,
                                    clText !== "—" ? clText : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                                <span className="xl:hidden">
                                  <CompactRating score={rating.score} title={rating.label} />
                                </span>
                                {verdict === "unverified" ||
                                part.specConfidence === "unverified" ? (
                                  <span>Unverified</span>
                                ) : null}
                                {pricePerGb ? (
                                  <span className="text-[var(--text-secondary)]">{pricePerGb}</span>
                                ) : null}
                                {inStockStores > 1 ? (
                                  <span className="text-[var(--status-ok)]">
                                    {inStockStores} stores
                                  </span>
                                ) : null}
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

                          {/* Mobile / Tablet price */}
                          <div className="shrink-0 text-right xl:hidden">
                            {activeOffer ? (
                              <div
                                data-price
                                className="tabular-nums text-sm font-semibold text-[var(--text)]"
                              >
                                {formatINR(activeOffer.priceInr)}
                              </div>
                            ) : (
                              <div className="font-mono-spec text-xs text-[var(--muted)]">—</div>
                            )}
                            <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-[var(--muted)]">
                              {activeOffer ? (
                                <RetailerLogo
                                  retailerId={activeOffer.retailerId}
                                  name={storeName}
                                  size={13}
                                />
                              ) : null}
                              <span className="max-w-[110px] truncate">{storeName}</span>
                            </div>
                          </div>

                          {/* Desktop dedicated RAM columns */}
                          <div className="hidden min-w-0 overflow-hidden font-mono-spec leading-snug xl:block">
                            <div className="truncate text-xs font-medium text-[var(--text-secondary)]">
                              {speedText}
                            </div>
                            <div className="truncate text-[11px] text-[var(--muted)]">
                              {modText}
                            </div>
                          </div>
                          <div
                            data-testid={`fwl-${part.id}`}
                            className={`hidden min-w-0 overflow-hidden whitespace-nowrap font-mono-spec text-xs tabular-nums xl:block ${
                              fwlNs !== null && fwlNs <= 10.5
                                ? "font-semibold text-[var(--status-ok)]"
                                : "text-[var(--text)]"
                            }`}
                          >
                            {fwlText}
                          </div>
                          <div
                            data-testid={`cl-${part.id}`}
                            className="hidden min-w-0 overflow-hidden whitespace-nowrap font-mono-spec text-xs tabular-nums text-[var(--text-secondary)] xl:block"
                          >
                            {clText}
                          </div>
                          <div className="hidden min-w-0 overflow-hidden xl:block">
                            <CompactRating score={rating.score} title={rating.label} />
                          </div>
                          <div className="hidden min-w-0 overflow-hidden text-right xl:block">
                            {activeOffer ? (
                              <div
                                data-price
                                className="tabular-nums text-sm font-semibold text-[var(--text)]"
                              >
                                {formatINR(activeOffer.priceInr)}
                              </div>
                            ) : (
                              <div className="font-mono-spec text-xs text-[var(--muted)]">—</div>
                            )}
                            <div className="mt-0.5 inline-flex max-w-full items-center justify-end gap-1 text-[11px] text-[var(--muted)]">
                              {activeOffer ? (
                                <RetailerLogo
                                  retailerId={activeOffer.retailerId}
                                  name={storeName}
                                  size={13}
                                />
                              ) : null}
                              <span className="truncate">{storeName}</span>
                            </div>
                          </div>

                          <div className="col-span-2 flex justify-end xl:col-span-1">
                            <button
                              type="button"
                              onClick={() => handleSelect(part.id)}
                              data-testid={`select-part-${part.id}`}
                              className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Add</span>
                            </button>
                          </div>
                        </div>
                      );
                    }

                    // All other categories
                    return (
                      <div
                        key={part.id}
                        data-testid={`picker-row-${part.id}`}
                        data-verdict={verdict}
                        className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)] md:grid-cols-[minmax(0,1fr)_168px_54px_128px_70px] md:gap-3 ${
                          isIncompatible ? "opacity-60" : ""
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3 overflow-hidden">
                          <ProductThumb
                            partId={part.id}
                            name={part.name}
                            category={part.category}
                            imageUrl={part.imageUrl}
                            size="md"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5 overflow-hidden">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                href={`/parts/${category}/${part.id}`}
                                className="break-words [overflow-wrap:anywhere] text-sm font-medium leading-snug text-[var(--text)] hover:text-[var(--accent)]"
                              >
                                {part.name}
                              </Link>
                              {isIncompatible ? (
                                <span className="shrink-0 rounded bg-[var(--status-err-bg)] px-1.5 py-0.5 font-mono-spec text-[10px] font-semibold text-[var(--status-err)]">
                                  Incompatible
                                </span>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-spec text-[11px] text-[var(--muted)]">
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

                            <div className="flex items-center gap-2 text-xs text-[var(--muted)] md:hidden">
                              <CompactRating score={rating.score} title={rating.label} />
                              <span>·</span>
                              {activeOffer ? (
                                <span className="inline-flex min-w-0 items-center gap-1 text-[var(--text-secondary)]">
                                  <RetailerLogo
                                    retailerId={activeOffer.retailerId}
                                    name={storeName}
                                    size={14}
                                  />
                                  <span className="truncate">{storeName}</span>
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

                        {/* Mobile price */}
                        <div className="shrink-0 text-right md:hidden">
                          {activeOffer ? (
                            <div
                              data-price
                              className="tabular-nums text-sm font-semibold text-[var(--text)]"
                            >
                              {formatINR(activeOffer.priceInr)}
                            </div>
                          ) : (
                            <div className="font-mono-spec text-xs text-[var(--muted)]">—</div>
                          )}
                        </div>

                        {/* Desktop Key Specs */}
                        <div className="hidden min-w-0 overflow-hidden break-words font-mono-spec text-xs leading-snug text-[var(--muted)] md:block">
                          {formatKeySpec(part)}
                        </div>

                        {/* Desktop Rating */}
                        <div className="hidden min-w-0 overflow-hidden md:block">
                          <CompactRating score={rating.score} title={rating.label} />
                        </div>

                        {/* Desktop Price / Store */}
                        <div className="hidden min-w-0 overflow-hidden text-right md:block">
                          {activeOffer ? (
                            <div
                              data-price
                              className="tabular-nums text-sm font-semibold text-[var(--text)]"
                            >
                              {formatINR(activeOffer.priceInr)}
                            </div>
                          ) : (
                            <div className="font-mono-spec text-xs text-[var(--muted)]">—</div>
                          )}
                          <div className="mt-0.5 inline-flex max-w-full items-center justify-end gap-1 text-[11px] text-[var(--muted)]">
                            {activeOffer ? (
                              <>
                                <RetailerLogo
                                  retailerId={activeOffer.retailerId}
                                  name={storeName}
                                  size={13}
                                />
                                <span className="truncate">{storeName}</span>
                              </>
                            ) : (
                              <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.2 font-mono-spec text-[10px] text-[var(--muted)]">
                                Out of stock
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="col-span-2 flex justify-end md:col-span-1">
                          <button
                            type="button"
                            onClick={() => handleSelect(part.id)}
                            data-testid={`select-part-${part.id}`}
                            className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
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
                        aria-label="Prev page"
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
