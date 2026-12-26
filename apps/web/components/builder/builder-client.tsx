"use client";

import { evaluateBuild, resolveBuild } from "@rig/engine";
import {
  type CartItem,
  type OptimizerMode,
  optimizeAllModes,
  type PricedOffer,
} from "@rig/pricing";
import {
  type BuildExportRow,
  type BuildV1,
  CATEGORY_LABELS,
  CORE_CATEGORIES,
  decodeBuildFromUrlParam,
  encodeBuildToUrlParam,
  exportBuildBBCode,
  exportBuildCsv,
  exportBuildHtmlTable,
  exportBuildPlainText,
  exportBuildRedditMarkdown,
  formatINR,
  type PartByCategory,
  type PartCategory,
  SECONDARY_CATEGORIES,
} from "@rig/schema";
import {
  AlertCircle,
  AlertTriangle,
  BatteryCharging,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  CircuitBoard,
  Code2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Fan,
  HardDrive,
  History,
  Info,
  Link2,
  MemoryStick,
  Monitor,
  Pencil,
  Plus,
  Printer,
  Share2,
  SquareStack,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { BuildHistoryModal } from "@/components/builder/build-history-modal";
import { BuildMarkupModal, type MarkupTab } from "@/components/builder/build-markup-modal";
import { CompatPanel } from "@/components/compat/compat-panel";
import { ProductThumb, RetailerLogo } from "@/components/ui/media-badges";
import { prefetchBuildCategories, prefetchCategoryCatalog, useCatalog } from "@/lib/catalog-client";
import type { CatalogSnapshotPart } from "@/lib/catalog-types";
import { formatKeySpec } from "@/lib/format-spec";
import {
  hasAnySelectedParts,
  isSingleSlot,
  type MultiSlot,
  type SingleSlot,
  useBuildStore,
} from "@/lib/store";

const SLOT_ICONS: Record<PartCategory, typeof Cpu> = {
  cpu: Cpu,
  cpu_cooler: Fan,
  motherboard: CircuitBoard,
  memory: MemoryStick,
  storage: HardDrive,
  gpu: SquareStack,
  case: Box,
  psu: Zap,
  ups: BatteryCharging,
  monitor: Monitor,
};

const CHOOSE_CTA_LABELS: Record<PartCategory, string> = {
  cpu: "Choose CPU",
  cpu_cooler: "Choose Cooler",
  motherboard: "Choose Motherboard",
  memory: "Choose Memory",
  storage: "Choose Storage",
  gpu: "Choose GPU",
  case: "Choose Case",
  psu: "Choose Power Supply",
  ups: "Choose UPS",
  monitor: "Choose Monitor",
};

export function BuilderClient({
  initialEncodedLink = null,
}: {
  initialEncodedLink?: string | null;
}) {
  const router = useRouter();

  const build = useBuildStore((s) => s.build);
  const history = useBuildStore((s) => s.history);
  const hydrated = useBuildStore((s) => s.hydrated);
  const setBuildName = useBuildStore((s) => s.setBuildName);
  const removeSinglePart = useBuildStore((s) => s.removeSinglePart);
  const removeMultiPart = useBuildStore((s) => s.removeMultiPart);
  const setMultiQty = useBuildStore((s) => s.setMultiQty);
  const replaceBuild = useBuildStore((s) => s.replaceBuild);
  const clearBuild = useBuildStore((s) => s.clearBuild);
  const restoreFromHistory = useBuildStore((s) => s.restoreFromHistory);
  const clearHistory = useBuildStore((s) => s.clearHistory);

  const selectedAndHistoryIds = useMemo(() => {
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
    for (const h of history) ids.push(h.partId);
    return ids;
  }, [build.items, history]);

  const { catalog } = useCatalog(null, selectedAndHistoryIds);

  const [copiedLink, setCopiedLink] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [savedSlug, setSavedSlug] = useState<string | null>(null);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [markupModalOpen, setMarkupModalOpen] = useState(false);
  const [markupInitialTab, setMarkupInitialTab] = useState<MarkupTab>("reddit");
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [optMode, setOptMode] = useState<OptimizerMode>("split");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [origin, setOrigin] = useState("https://rigcraft.in");
  const [pendingImport, setPendingImport] = useState<{
    build: BuildV1;
    droppedCount: number;
  } | null>(null);
  const processedParamRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  // Reset saved short slug whenever build contents change
  const buildFingerprint = useMemo(() => JSON.stringify(build), [build]);
  useEffect(() => {
    void buildFingerprint;
    setSavedSlug(null);
  }, [buildFingerprint]);

  // Background prefetch all unselected categories in priority order so clicking
  // "+ Choose Cooler / Motherboard / RAM / GPU" opens instantaneously with 0 ms wait!
  useEffect(() => {
    if (!hydrated) return;
    const it = build.items;
    const priorityOrder: PartCategory[] = [];
    if (!it.cpu) priorityOrder.push("cpu");
    if (!it.cpu_cooler) priorityOrder.push("cpu_cooler");
    if (!it.motherboard) priorityOrder.push("motherboard");
    if (it.memory.length === 0) priorityOrder.push("memory");
    if (it.storage.length === 0) priorityOrder.push("storage");
    if (!it.gpu) priorityOrder.push("gpu");
    if (!it.case) priorityOrder.push("case");
    if (!it.psu) priorityOrder.push("psu");
    if (!it.ups) priorityOrder.push("ups");
    if (it.monitor.length === 0) priorityOrder.push("monitor");

    prefetchBuildCategories(priorityOrder);
    for (const cat of priorityOrder.slice(0, 4)) {
      router.prefetch(`/parts/${cat}?pick=1`);
    }
  }, [hydrated, build.items, router]);

  const { catalogById, idToShortId, shortIdToPart, upsCatalog } = useMemo(() => {
    const byId = new Map<string, CatalogSnapshotPart>();
    const toShort = new Map<string, number>();
    const fromShort = new Map<number, { id: string; category: PartCategory }>();
    const upsList: PartByCategory<"ups">[] = [];

    if (catalog) {
      for (const p of catalog.parts) {
        byId.set(p.id, p);
        toShort.set(p.id, p.shortId);
        fromShort.set(p.shortId, { id: p.id, category: p.category });
        if (p.category === "ups") {
          upsList.push(p as PartByCategory<"ups">);
        }
      }
    }

    return {
      catalogById: byId,
      idToShortId: toShort,
      shortIdToPart: fromShort,
      upsCatalog: upsList,
    };
  }, [catalog]);

  // Handle `/build?l=...` import cleanly once catalog & store are hydrated
  const linkParam = initialEncodedLink;
  useEffect(() => {
    if (!linkParam || !catalog || !hydrated) return;
    if (processedParamRef.current === linkParam) return;
    processedParamRef.current = linkParam;

    const decoded = decodeBuildFromUrlParam(linkParam, shortIdToPart);
    const currentHasParts = hasAnySelectedParts(useBuildStore.getState().build);

    if (currentHasParts) {
      setPendingImport({
        build: decoded.build,
        droppedCount: decoded.droppedShortIds.length,
      });
    } else {
      replaceBuild(decoded.build);
      if (decoded.droppedShortIds.length > 0) {
        setToastMsg(
          `Skipped ${decoded.droppedShortIds.length} unknown part ID${decoded.droppedShortIds.length === 1 ? "" : "s"} from link.`,
        );
      }
      router.replace("/build");
    }
  }, [linkParam, catalog, hydrated, shortIdToPart, replaceBuild, router]);

  const resolvedBuild = useMemo(() => resolveBuild(build, catalogById), [build, catalogById]);

  const evaluation = useMemo(
    () => evaluateBuild(resolvedBuild, { upsCatalog }),
    [resolvedBuild, upsCatalog],
  );

  const coreSelectedCount = useMemo(() => {
    let n = 0;
    if (build.items.cpu) n += 1;
    if (build.items.cpu_cooler) n += 1;
    if (build.items.motherboard) n += 1;
    if (build.items.memory.length > 0) n += 1;
    if (build.items.storage.length > 0) n += 1;
    if (build.items.gpu) n += 1;
    if (build.items.case) n += 1;
    if (build.items.psu) n += 1;
    return n;
  }, [build]);

  const secondarySelectedCount = useMemo(() => {
    return (build.items.ups ? 1 : 0) + (build.items.monitor.length > 0 ? 1 : 0);
  }, [build]);

  const cartItems = useMemo<CartItem[]>(() => {
    const out: CartItem[] = [];
    const pushSingle = (id: string | undefined) => {
      if (id) out.push({ partId: id, qty: 1 });
    };
    pushSingle(build.items.cpu);
    pushSingle(build.items.cpu_cooler);
    pushSingle(build.items.motherboard);
    pushSingle(build.items.gpu);
    pushSingle(build.items.case);
    pushSingle(build.items.psu);
    pushSingle(build.items.ups);
    for (const m of build.items.memory) out.push({ partId: m.id, qty: m.qty });
    for (const s of build.items.storage) out.push({ partId: s.id, qty: s.qty });
    for (const d of build.items.monitor) out.push({ partId: d.id, qty: d.qty });
    return out;
  }, [build]);

  const optimizedByMode = useMemo(() => {
    const offersMap = new Map<string, readonly PricedOffer[]>();
    if (catalog) {
      for (const part of catalog.parts) {
        offersMap.set(part.id, part.offers);
      }
    }
    const snapshotNow = catalog ? new Date(catalog.generatedAt) : new Date();
    return optimizeAllModes(cartItems, offersMap, snapshotNow);
  }, [cartItems, catalog]);

  const activeOpt = optimizedByMode[optMode];
  const totalPriceInr = activeOpt.totalInr;
  const hasParts = hasAnySelectedParts(build);

  const storeBreakdown = useMemo(() => {
    const byStore = new Map<
      string,
      { retailerId: string; name: string; count: number; total: number }
    >();
    for (const item of cartItems) {
      const assigned = activeOpt.assignments[item.partId];
      if (!assigned) continue;
      const existing = byStore.get(assigned.retailerId);
      const name = catalog?.retailers[assigned.retailerId]?.name ?? assigned.retailerId;
      if (existing) {
        existing.count += item.qty;
        existing.total += assigned.lineTotalInr;
      } else {
        byStore.set(assigned.retailerId, {
          retailerId: assigned.retailerId,
          name,
          count: item.qty,
          total: assigned.lineTotalInr,
        });
      }
    }
    return [...byStore.values()].sort((a, b) => b.total - a.total);
  }, [cartItems, activeOpt, catalog]);

  const encodedParam = useMemo(() => {
    if (!hasParts || idToShortId.size === 0) return "";
    return encodeBuildToUrlParam(build, idToShortId);
  }, [build, hasParts, idToShortId]);

  const permalinkUrl = useMemo(() => {
    if (savedSlug) return `${origin}/b/${savedSlug}`;
    if (encodedParam) return `${origin}/build?l=${encodedParam}`;
    return `${origin}/build`;
  }, [origin, savedSlug, encodedParam]);

  const recommendedUpsText = useMemo(() => {
    const ups = evaluation.ups;
    if (!ups || evaluation.power.dcPeakW === 0) return "—";
    if (resolvedBuild.ups && ups.runtimeLabel) {
      return `${ups.acPeakW} W AC · ${ups.runtimeLabel}`;
    }
    const firstRecId = ups.recommendedUpsIds[0];
    const firstRec = firstRecId ? catalogById.get(firstRecId) : undefined;
    if (firstRec && firstRec.category === "ups" && firstRec.specs.va) {
      return `${firstRec.specs.va}VA / ${firstRec.specs.watts}W (${ups.acPeakW} W AC)`;
    }
    return `>= ${ups.fallbackVA} VA (${ups.acPeakW} W AC)`;
  }, [evaluation, resolvedBuild.ups, catalogById]);

  const compatSummaryText = useMemo(() => {
    const errorCount = evaluation.issues.filter((i) => i.severity === "error").length;
    const warnCount = evaluation.issues.filter((i) => i.severity === "warning").length;
    if (evaluation.status === "empty") return "Empty build";
    if (errorCount > 0) {
      return `${errorCount} compatibility ${errorCount === 1 ? "error" : "errors"}`;
    }
    if (evaluation.unverifiedCount > 0) {
      return `${evaluation.unverifiedCount} unverified clearance check(s)`;
    }
    if (warnCount > 0) {
      return `${warnCount} ${warnCount === 1 ? "warning" : "warnings"}`;
    }
    return "Compatible (0 errors)";
  }, [evaluation]);

  const markupExports = useMemo<Record<MarkupTab, string>>(() => {
    const rows: BuildExportRow[] = [];
    const pushSingle = (category: PartCategory, id: string | undefined) => {
      if (!id) return;
      const part = catalogById.get(id);
      const assigned = activeOpt.assignments[id];
      const storeName = assigned
        ? (catalog?.retailers[assigned.retailerId]?.name ?? assigned.retailerId)
        : "Unavailable";
      rows.push({
        category,
        name: part?.name ?? id,
        qty: 1,
        storeName,
        priceInr: assigned ? assigned.lineTotalInr : null,
        url: assigned?.url,
      });
    };
    pushSingle("cpu", build.items.cpu);
    pushSingle("cpu_cooler", build.items.cpu_cooler);
    pushSingle("motherboard", build.items.motherboard);
    for (const m of build.items.memory) {
      const part = catalogById.get(m.id);
      const assigned = activeOpt.assignments[m.id];
      rows.push({
        category: "memory",
        name: part?.name ?? m.id,
        qty: m.qty,
        storeName: assigned
          ? (catalog?.retailers[assigned.retailerId]?.name ?? assigned.retailerId)
          : "Unavailable",
        priceInr: assigned ? assigned.lineTotalInr : null,
        url: assigned?.url,
      });
    }
    for (const s of build.items.storage) {
      const part = catalogById.get(s.id);
      const assigned = activeOpt.assignments[s.id];
      rows.push({
        category: "storage",
        name: part?.name ?? s.id,
        qty: s.qty,
        storeName: assigned
          ? (catalog?.retailers[assigned.retailerId]?.name ?? assigned.retailerId)
          : "Unavailable",
        priceInr: assigned ? assigned.lineTotalInr : null,
        url: assigned?.url,
      });
    }
    pushSingle("gpu", build.items.gpu);
    pushSingle("case", build.items.case);
    pushSingle("psu", build.items.psu);
    pushSingle("ups", build.items.ups);
    for (const d of build.items.monitor) {
      const part = catalogById.get(d.id);
      const assigned = activeOpt.assignments[d.id];
      rows.push({
        category: "monitor",
        name: part?.name ?? d.id,
        qty: d.qty,
        storeName: assigned
          ? (catalog?.retailers[assigned.retailerId]?.name ?? assigned.retailerId)
          : "Unavailable",
        priceInr: assigned ? assigned.lineTotalInr : null,
        url: assigned?.url,
      });
    }

    const compatibilityNotes = evaluation.issues.map(
      (issue) =>
        `[${issue.severity.toUpperCase()} · ${issue.ruleId}] ${issue.title}: ${issue.detail}`,
    );

    const exportInput = {
      title: build.name?.trim() || "Custom Indian PC Build",
      rows,
      totalInr: totalPriceInr,
      dcPeakW: evaluation.power.dcPeakW,
      psuWattageW: evaluation.power.psuWattageW ?? null,
      upsSummary: recommendedUpsText !== "—" ? recommendedUpsText : undefined,
      compatSummary: compatSummaryText,
      compatibilityNotes,
      shareUrl: permalinkUrl,
    };

    return {
      reddit: exportBuildRedditMarkdown(exportInput),
      plain: exportBuildPlainText(exportInput),
      bbcode: exportBuildBBCode(exportInput),
      html: exportBuildHtmlTable(exportInput),
      csv: exportBuildCsv(exportInput),
    };
  }, [
    build,
    catalog,
    catalogById,
    activeOpt,
    totalPriceInr,
    evaluation,
    recommendedUpsText,
    compatSummaryText,
    permalinkUrl,
  ]);

  const handleCopyPermalink = async () => {
    if (!hasParts) return;
    try {
      await navigator.clipboard.writeText(permalinkUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setToastMsg(`Build link: ${permalinkUrl}`);
    }
  };

  const handleShareBuild = async () => {
    if (!hasParts || sharing) return;
    setSharing(true);
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(build),
      });
      if (!res.ok) {
        setToastMsg("Could not create shareable build link.");
        return;
      }
      const data = (await res.json()) as { slug: string; url: string };
      setSavedSlug(data.slug);
      try {
        await navigator.clipboard.writeText(`${window.location.origin}${data.url}`);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } catch {
        // Ignore clipboard denial
      }
      setToastMsg(`Saved permanent link: ${window.location.origin}${data.url}`);
    } finally {
      setSharing(false);
    }
  };

  const openMarkupWithTab = (tab: MarkupTab) => {
    setMarkupInitialTab(tab);
    setMarkupModalOpen(true);
  };

  const handleDownloadPng = async () => {
    if (!hasParts || downloadingPng) return;
    setDownloadingPng(true);
    try {
      const res = await fetch("/api/build-card", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ build, mode: optMode }),
      });
      if (!res.ok) {
        setToastMsg("Could not generate build sheet PNG.");
        return;
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeName = (build.name?.trim() || "rigcraft-build")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40);
      a.href = blobUrl;
      a.download = `${safeName || "rigcraft-build"}-sheet.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } catch {
      setToastMsg("Failed to download PNG build sheet.");
    } finally {
      setDownloadingPng(false);
    }
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const confirmOverwrite = () => {
    if (!pendingImport) return;
    replaceBuild(pendingImport.build);
    if (pendingImport.droppedCount > 0) {
      setToastMsg(
        `Skipped ${pendingImport.droppedCount} unknown part ID${pendingImport.droppedCount === 1 ? "" : "s"} from link.`,
      );
    }
    setPendingImport(null);
    router.replace("/build");
  };

  const cancelOverwrite = () => {
    setPendingImport(null);
    router.replace("/build");
  };

  const compatBadge = useMemo(() => {
    if (evaluation.status === "empty") {
      return {
        label: "Empty build",
        cls: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
        bannerBg: "bg-[var(--banner-info-bg)] text-[var(--banner-info-fg)]",
        bannerText: "Add components below to run live physical & electrical compatibility checks.",
        Icon: Info,
      };
    }
    if (evaluation.status === "errors") {
      const n = evaluation.issues.filter((i) => i.severity === "error").length;
      return {
        label: `${n} ${n === 1 ? "error" : "errors"}`,
        cls: "bg-[var(--status-err-bg)] text-[var(--status-err)]",
        bannerBg: "bg-[var(--banner-err-bg)] text-[var(--banner-err-fg)]",
        bannerText: `Compatibility: ${n} ${n === 1 ? "incompatibility" : "incompatibilities"} found — review fixes below.`,
        Icon: AlertCircle,
      };
    }
    if (evaluation.status === "warnings") {
      if (evaluation.unverifiedCount > 0) {
        return {
          label: `${evaluation.unverifiedCount} unverified`,
          cls: "bg-[var(--surface-elevated)] text-[var(--muted)]",
          bannerBg: "bg-[var(--banner-warn-bg)] text-[var(--banner-warn-fg)]",
          bannerText: `Compatibility: ${evaluation.unverifiedCount} unverified clearance check(s) — see notes below.`,
          Icon: AlertTriangle,
        };
      }
      const w = evaluation.issues.filter((i) => i.severity === "warning").length;
      return {
        label: `${w} ${w === 1 ? "warning" : "warnings"}`,
        cls: "bg-[var(--status-warn-bg)] text-[var(--status-warn)]",
        bannerBg: "bg-[var(--banner-warn-bg)] text-[var(--banner-warn-fg)]",
        bannerText: `Compatibility: ${w} ${w === 1 ? "warning" : "warnings"} noted — see details below.`,
        Icon: AlertTriangle,
      };
    }
    return {
      label: "Compatible",
      cls: "bg-[var(--status-ok-bg)] text-[var(--status-ok)]",
      bannerBg: "bg-[var(--banner-ok-bg)] text-[var(--banner-ok-fg)]",
      bannerText: "Compatibility: No issues or incompatibilities found.",
      Icon: CheckCircle2,
    };
  }, [evaluation]);

  const rawWattagePct = useMemo(() => {
    const denom = evaluation.power.psuWattageW ?? evaluation.power.recommendedPsuW;
    if (!denom || denom <= 0) return 0;
    return Math.round((evaluation.power.dcPeakW / denom) * 100);
  }, [evaluation.power]);
  const wattageBarWidth = Math.min(100, rawWattagePct);

  const warmCategory = (cat: PartCategory) => {
    prefetchCategoryCatalog(cat);
    router.prefetch(`/parts/${cat}?pick=1`);
  };

  const renderSlotRows = (category: PartCategory) => {
    const SlotIcon = SLOT_ICONS[category];

    if (isSingleSlot(category)) {
      const selectedId = build.items[category as SingleSlot];
      const part = selectedId ? catalogById.get(selectedId) : undefined;
      const assigned = selectedId ? activeOpt.assignments[selectedId] : undefined;
      const isUncovered = Boolean(
        catalog && selectedId && activeOpt.uncoveredPartIds.includes(selectedId),
      );
      const displayPrice = assigned ? assigned.lineTotalInr : null;
      const storeId = assigned?.retailerId;
      const storeUrl = assigned?.url;
      const storeName = isUncovered
        ? "Unavailable"
        : storeId
          ? (catalog?.retailers[storeId]?.name ?? storeId)
          : "—";

      return (
        <div
          key={category}
          data-testid="build-row"
          data-slot={category}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)] md:grid-cols-[132px_minmax(0,1fr)_110px_82px_114px_100px] md:gap-2.5"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--text)]">
            <SlotIcon className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
            <span>{CATEGORY_LABELS[category]}</span>
          </div>

          {part && isUncovered ? (
            <div
              data-testid={`row-price-unavailable-${category}`}
              className="text-right font-mono-spec text-xs text-[var(--status-warn)] md:order-4"
            >
              —
            </div>
          ) : part ? (
            <div
              data-price
              className="tabular-nums text-right text-sm font-semibold text-[var(--text)] md:order-4"
            >
              {formatINR(displayPrice ?? 0)}
            </div>
          ) : (
            <div className="hidden text-right font-mono-spec text-xs text-[var(--muted)] md:order-4 md:block">
              —
            </div>
          )}

          <div
            className={`min-w-0 text-xs md:order-2 md:text-sm ${!part ? "md:col-span-2" : ""}`}
            data-clip-check
          >
            {part ? (
              <div className="flex items-center gap-2.5">
                <ProductThumb
                  partId={part.id}
                  name={part.name}
                  category={part.category}
                  imageUrl={part.imageUrl}
                  size="sm"
                />
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <Link
                    href={`/parts/${category}/${part.id}`}
                    className="font-medium text-[var(--text)] hover:text-[var(--accent)]"
                  >
                    {part.name}
                  </Link>
                  {part.specConfidence === "unverified" ? (
                    <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono-spec text-[10px] text-[var(--muted)]">
                      Unverified specs
                    </span>
                  ) : null}
                </div>
              </div>
            ) : (
              <Link
                href={`/parts/${category}?pick=1`}
                onMouseEnter={() => warmCategory(category)}
                onFocus={() => warmCategory(category)}
                data-testid={`choose-${category}`}
                className="no-print inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{CHOOSE_CTA_LABELS[category]}</span>
              </Link>
            )}
          </div>

          {part ? (
            <div className="hidden font-mono-spec text-xs text-[var(--muted)] md:order-3 md:block">
              {formatKeySpec(part)}
            </div>
          ) : null}

          <div className="hidden min-w-0 text-xs text-[var(--muted)] md:order-5 md:block">
            {storeUrl && storeId ? (
              <a
                href={storeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--accent)]"
              >
                <RetailerLogo retailerId={storeId} name={storeName} size={18} />
                <span className="truncate">{storeName}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            ) : (
              storeName
            )}
          </div>

          <div className="no-print flex items-center justify-end gap-1.5 md:order-6">
            {part ? (
              <>
                <Link
                  href={`/parts/${category}?pick=1`}
                  onMouseEnter={() => warmCategory(category)}
                  onFocus={() => warmCategory(category)}
                  data-testid={`choose-${category}`}
                  className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  Change
                </Link>
                <button
                  type="button"
                  onClick={() => removeSinglePart(category as SingleSlot)}
                  aria-label={`Remove ${CATEGORY_LABELS[category]}`}
                  data-testid={`remove-${category}`}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--status-err)] hover:text-[var(--status-err)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            ) : null}
          </div>
        </div>
      );
    }

    // Multi-slot category: memory, storage, monitor
    const slotKey = category as MultiSlot;
    const entries = build.items[slotKey];

    if (entries.length === 0) {
      return (
        <div
          key={category}
          data-testid="build-row"
          data-slot={category}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)] md:grid-cols-[132px_minmax(0,1fr)_110px_82px_114px_100px] md:gap-2.5"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--text)]">
            <SlotIcon className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
            <span>{CATEGORY_LABELS[category]}</span>
          </div>
          <div className="hidden text-right font-mono-spec text-xs text-[var(--muted)] md:order-4 md:block">
            —
          </div>
          <div className="text-xs md:order-2 md:col-span-2 md:text-sm" data-clip-check>
            <Link
              href={`/parts/${category}?pick=1`}
              onMouseEnter={() => warmCategory(category)}
              onFocus={() => warmCategory(category)}
              data-testid={`choose-${category}`}
              className="no-print inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{CHOOSE_CTA_LABELS[category]}</span>
            </Link>
          </div>
          <div className="hidden text-xs text-[var(--muted)] md:order-5 md:block">—</div>
          <div className="hidden md:order-6 md:block" />
        </div>
      );
    }

    return entries.map((entry, idx) => {
      const part = catalogById.get(entry.id);
      const assigned = activeOpt.assignments[entry.id];
      const isUncovered = Boolean(catalog && activeOpt.uncoveredPartIds.includes(entry.id));
      const linePrice = assigned ? assigned.lineTotalInr : null;
      const storeId = assigned?.retailerId;
      const storeUrl = assigned?.url;
      const storeName = isUncovered
        ? "Unavailable"
        : storeId
          ? (catalog?.retailers[storeId]?.name ?? storeId)
          : "—";

      return (
        <div
          key={`${category}-${entry.id}`}
          data-testid="build-row"
          data-slot={category}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)] md:grid-cols-[132px_minmax(0,1fr)_110px_82px_114px_100px] md:gap-2.5"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-[var(--text)]">
            {idx === 0 ? (
              <>
                <SlotIcon className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                <span>{CATEGORY_LABELS[category]}</span>
              </>
            ) : null}
          </div>

          {isUncovered ? (
            <div
              data-testid={`row-price-unavailable-${category}-${entry.id}`}
              className="text-right font-mono-spec text-xs text-[var(--status-warn)] md:order-4"
            >
              —
            </div>
          ) : (
            <div
              data-price
              className="tabular-nums text-right text-sm font-semibold text-[var(--text)] md:order-4"
            >
              {formatINR(linePrice ?? 0)}
            </div>
          )}

          <div className="min-w-0 text-xs md:order-2 md:text-sm" data-clip-check>
            <div className="flex items-center gap-2.5">
              {part ? (
                <ProductThumb
                  partId={part.id}
                  name={part.name}
                  category={part.category}
                  imageUrl={part.imageUrl}
                  size="sm"
                />
              ) : null}
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {part ? (
                  <Link
                    href={`/parts/${category}/${part.id}`}
                    className="font-medium text-[var(--text)] hover:text-[var(--accent)]"
                  >
                    {part.name}
                  </Link>
                ) : (
                  <span className="font-medium text-[var(--text)]">{entry.id}</span>
                )}
                <span className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono-spec text-[11px] text-[var(--text-secondary)]">
                  <button
                    type="button"
                    aria-label={`Decrease quantity for ${part?.name ?? entry.id}`}
                    onClick={() => setMultiQty(slotKey, entry.id, entry.qty - 1)}
                    className="no-print px-0.5 hover:text-[var(--accent)]"
                  >
                    −
                  </button>
                  <span className="tabular-nums">×{entry.qty}</span>
                  <button
                    type="button"
                    aria-label={`Increase quantity for ${part?.name ?? entry.id}`}
                    onClick={() => setMultiQty(slotKey, entry.id, entry.qty + 1)}
                    className="no-print px-0.5 hover:text-[var(--accent)]"
                  >
                    +
                  </button>
                </span>
              </div>
            </div>
          </div>

          <div className="hidden font-mono-spec text-xs text-[var(--muted)] md:order-3 md:block">
            {part ? formatKeySpec(part) : "—"}
          </div>

          <div className="hidden min-w-0 text-xs text-[var(--muted)] md:order-5 md:block">
            {storeUrl && storeId ? (
              <a
                href={storeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--accent)]"
              >
                <RetailerLogo retailerId={storeId} name={storeName} size={18} />
                <span className="truncate">{storeName}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            ) : (
              storeName
            )}
          </div>

          <div className="no-print flex items-center justify-end gap-1.5 md:order-6">
            {idx === entries.length - 1 ? (
              <Link
                href={`/parts/${category}?pick=1`}
                onMouseEnter={() => warmCategory(category)}
                onFocus={() => warmCategory(category)}
                data-testid={`choose-${category}`}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => removeMultiPart(slotKey, entry.id)}
              aria-label={`Remove ${part?.name ?? CATEGORY_LABELS[category]}`}
              data-testid={`remove-${category}-${entry.id}`}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--status-err)] hover:text-[var(--status-err)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      );
    });
  };

  const StatusBannerIcon = compatBadge.Icon;

  return (
    <div className="space-y-5">
      {/* Print-only title header for single-page PDF export */}
      <div className="print-only hidden border-b-2 border-[var(--border-strong)] pb-3">
        <div className="flex items-baseline justify-between">
          <div>
            <div className="font-mono-spec text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              RigCraft IN · Indian PC Build Sheet
            </div>
            <div className="mt-1 text-2xl font-bold text-[var(--text)]">
              {build.name?.trim() || "Custom Indian PC Build"}
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono-spec text-xs text-[var(--muted)]">ESTIMATED TOTAL</div>
            <div className="tabular-nums text-2xl font-bold text-[var(--text)]">
              {formatINR(totalPriceInr)}
            </div>
          </div>
        </div>
      </div>

      {/* Header with inline editable build name */}
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
              System Builder
            </h1>
            <span
              data-testid="core-count-pill"
              className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 font-mono-spec text-xs tabular-nums text-[var(--text-secondary)]"
            >
              {coreSelectedCount} / 8 core selected
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Pencil className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
            <input
              type="text"
              value={build.name ?? ""}
              onChange={(e) => setBuildName(e.target.value)}
              maxLength={60}
              aria-label="Build title"
              placeholder="Name your build (e.g. ₹1.2L 1440p Gaming Rig)..."
              data-testid="build-name-input"
              className="w-full max-w-md rounded border border-transparent bg-transparent px-1.5 py-0.5 text-sm text-[var(--text-secondary)] placeholder:text-[var(--muted)] hover:border-[var(--border)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:text-[var(--text)] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {toastMsg ? (
        <div
          role="status"
          data-testid="builder-toast"
          className="no-print flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 text-xs text-[var(--text)]"
        >
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            aria-label="Dismiss message"
            className="text-[var(--muted)] hover:text-[var(--text)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {pendingImport ? (
        <div
          role="alert"
          data-testid="import-confirm-banner"
          className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-4 py-3 text-sm"
        >
          <span className="text-[var(--text)]">
            Replace your current build with the build from this link?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="confirm-replace-build"
              onClick={confirmOverwrite}
              className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
            >
              Replace build
            </button>
            <button
              type="button"
              data-testid="cancel-replace-build"
              onClick={cancelOverwrite}
              className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
            >
              Keep current
            </button>
          </div>
        </div>
      ) : null}

      {/* Mobile sticky total bar */}
      <div
        data-testid="mobile-total-bar"
        data-layout-check
        className="no-print sticky top-0 z-10 flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 lg:hidden"
      >
        <div className="flex items-baseline gap-2">
          <span className="text-[11px] uppercase tracking-wider text-[var(--muted)]">Total</span>
          <span data-price className="tabular-nums text-base font-semibold text-[var(--text)]">
            {formatINR(totalPriceInr)}
          </span>
        </div>
        <div className="font-mono-spec text-xs text-[var(--muted)] tabular-nums">
          {evaluation.power.dcPeakW} W · {compatBadge.label}
        </div>
      </div>

      {/* PCPartPicker-inspired Permalink + Multi-Markup + History Toolbar + Attached Compatibility/Wattage Strip */}
      <section
        data-layout-check
        aria-label="Build actions and compatibility status"
        className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        {/* Row 1: Permalink Box + Markup Formats + History + PNG/PDF */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2.5">
          {/* Permalink URL Box (PCPartPicker style) */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:max-w-md">
            <div className="flex min-w-0 flex-1 items-center rounded-md border border-[var(--border)] bg-[var(--bg)]">
              <span className="flex shrink-0 items-center pl-2.5 text-[var(--muted)]">
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <input
                type="text"
                readOnly
                value={permalinkUrl}
                aria-label="Build permalink URL"
                data-testid="permalink-input"
                onFocus={(e) => e.currentTarget.select()}
                className="font-mono-spec w-full min-w-0 truncate bg-transparent px-2 py-1.5 text-[11px] text-[var(--text-secondary)] focus:text-[var(--text)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyPermalink}
                disabled={!hasParts}
                aria-label="Copy build permalink"
                data-testid="copy-link-btn"
                data-encoded-link={encodedParam}
                title="Copy permalink"
                className="inline-flex h-7 shrink-0 items-center gap-1 border-l border-[var(--border)] px-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {copiedLink ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              {hasParts ? (
                <a
                  href={savedSlug ? `/b/${savedSlug}` : `/build?l=${encodedParam}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open build permalink in new tab"
                  data-testid="open-permalink-btn"
                  title="Visit permalink"
                  className="inline-flex h-7 shrink-0 items-center border-l border-[var(--border)] px-2 text-[var(--text-secondary)] hover:text-[var(--accent)]"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleShareBuild}
              disabled={!hasParts || sharing}
              data-testid="share-build-btn"
              title="Create short /b/... link"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{sharing ? "Saving..." : "Short URL"}</span>
            </button>
          </div>

          {/* Right: Multi-Markup strip + PNG + PDF + History + Clear */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5 text-[11px]">
              <span className="hidden items-center gap-1 px-2 font-medium text-[var(--muted)] xl:inline-flex">
                <Code2 className="h-3 w-3" aria-hidden="true" />
                <span>Markup:</span>
              </span>
              {(
                [
                  ["reddit", "Reddit"],
                  ["plain", "Text"],
                  ["bbcode", "BBCode"],
                  ["html", "HTML"],
                  ["csv", "CSV"],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => openMarkupWithTab(tabKey)}
                  disabled={!hasParts}
                  data-testid={tabKey === "reddit" ? "open-markup-btn" : `open-markup-${tabKey}`}
                  className="rounded px-2 py-1 font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!hasParts || downloadingPng}
              data-testid="download-png-btn"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{downloadingPng ? "PNG..." : "PNG"}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintPdf}
              disabled={!hasParts}
              data-testid="print-pdf-btn"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={() => setHistoryModalOpen(true)}
              data-testid="open-history-btn"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>History</span>
              {history.length > 0 ? (
                <span className="rounded bg-[var(--accent-soft)] px-1 font-mono-spec text-[10px] font-semibold text-[var(--accent)] tabular-nums">
                  {history.length}
                </span>
              ) : null}
            </button>

            {hasParts ? (
              <button
                type="button"
                onClick={clearBuild}
                data-testid="clear-build-btn"
                title="Clear all selected parts"
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs font-medium text-[var(--muted)] transition-colors hover:border-[var(--status-err)] hover:text-[var(--status-err)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Attached full-width color-coded compatibility & wattage strip */}
        <div className="flex flex-col sm:flex-row">
          <div
            data-testid="compat-status-banner"
            className={`flex flex-1 items-center gap-2 px-4 py-2.5 text-xs font-medium ${compatBadge.bannerBg}`}
          >
            <StatusBannerIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{compatBadge.bannerText}</span>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 bg-[var(--banner-watt-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--banner-watt-fg)] sm:justify-end">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Estimated Wattage:</span>
            </span>
            <span className="font-mono-spec tabular-nums">
              {evaluation.power.dcPeakW} W
              {evaluation.power.psuWattageW ? ` / ${evaluation.power.psuWattageW} W` : ""}
            </span>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_272px] lg:items-start">
        <div className="space-y-4">
          <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            <div className="hidden grid-cols-[132px_minmax(0,1fr)_110px_82px_114px_100px] gap-2.5 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)] md:grid">
              <span>Component</span>
              <span>Selection</span>
              <span>Key Spec</span>
              <span className="text-right">Price</span>
              <span>Retailer</span>
              <span className="no-print text-right">Action</span>
            </div>

            <div className="divide-y divide-[var(--border)]">
              {CORE_CATEGORIES.map((category) => renderSlotRows(category))}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Estimated Total ({cartItems.reduce((s, x) => s + x.qty, 0)}{" "}
                {cartItems.reduce((s, x) => s + x.qty, 0) === 1 ? "item" : "items"})
              </span>
              <span data-price className="tabular-nums text-base font-bold text-[var(--text)]">
                {formatINR(totalPriceInr)}
              </span>
            </div>
          </div>

          <details
            data-testid="secondary-slots"
            open={secondarySelectedCount > 0 ? true : undefined}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)]"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]">
              <span className="flex items-center gap-2">
                <BatteryCharging className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span>Power backup &amp; display (UPS, Monitor)</span>
                {secondarySelectedCount > 0 ? (
                  <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono-spec text-[11px] text-[var(--accent)]">
                    {secondarySelectedCount} selected
                  </span>
                ) : null}
              </span>
              <ChevronDown className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
            </summary>
            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {SECONDARY_CATEGORIES.map((category) => renderSlotRows(category))}
            </div>
          </details>

          <CompatPanel issues={evaluation.issues} />
        </div>

        <aside
          data-testid="build-summary"
          data-layout-check
          aria-label="Build summary"
          className="print-break-avoid space-y-4 overflow-hidden rounded-lg border border-[var(--border)] border-t-2 border-t-[var(--accent)] bg-[var(--surface)] p-4 lg:sticky lg:top-5"
        >
          <div className="flex items-baseline justify-between border-b border-[var(--border)] pb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Estimated Total
            </span>
            <span
              data-testid="summary-total-price"
              data-price
              className="tabular-nums text-2xl font-bold text-[var(--text)]"
            >
              {formatINR(totalPriceInr)}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted)]">Compatibility</span>
              <span
                data-testid="summary-compat-pill"
                className={`rounded px-2 py-0.5 font-mono-spec font-semibold ${compatBadge.cls}`}
              >
                {compatBadge.label}
              </span>
            </div>

            <div className="space-y-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Peak Load</span>
                <span
                  data-testid="summary-wattage"
                  className="font-mono-spec font-semibold tabular-nums text-[var(--text)]"
                >
                  {evaluation.power.dcPeakW} W
                  {evaluation.power.psuWattageW ? ` / ${evaluation.power.psuWattageW} W` : ""}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                <div
                  className={`h-full ${
                    rawWattagePct > 100
                      ? "bg-[var(--status-err)]"
                      : rawWattagePct > 80
                        ? "bg-[var(--status-warn)]"
                        : "bg-[var(--accent)]"
                  }`}
                  style={{ width: `${wattageBarWidth}%` }}
                />
              </div>
              {evaluation.power.dcPeakW > 0 && !evaluation.power.psuWattageW ? (
                <div className="font-mono-spec text-[11px] text-[var(--muted)]">
                  Recommended PSU: {evaluation.power.recommendedPsuW} W
                </div>
              ) : null}
            </div>

            <div className="flex items-start justify-between gap-2">
              <span className="shrink-0 text-[var(--muted)]">UPS Sizing</span>
              <span
                data-testid="summary-ups"
                className="text-right font-mono-spec tabular-nums text-[var(--text)]"
              >
                {recommendedUpsText}
              </span>
            </div>

            {evaluation.radiatorPlacement ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted)]">AIO Placement</span>
                <span className="font-mono-spec capitalize text-[var(--text)]">
                  {evaluation.radiatorPlacement} mount
                </span>
              </div>
            ) : null}
          </div>

          {cartItems.length > 0 ? (
            <div className="space-y-3 border-t border-[var(--border)] pt-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Cart Optimizer</span>
                  <span
                    data-testid="optimizer-stores-count"
                    className="font-mono-spec text-[11px] text-[var(--text-secondary)]"
                  >
                    {activeOpt.storesUsed.length}{" "}
                    {activeOpt.storesUsed.length === 1 ? "store" : "stores"}
                  </span>
                </div>
                <div className="no-print grid grid-cols-3 gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5 text-[11px]">
                  {(
                    [
                      ["split", "Split"],
                      ["best_two", "Best 2"],
                      ["single_store", "Single"],
                    ] as const
                  ).map(([modeKey, label]) => (
                    <button
                      key={modeKey}
                      type="button"
                      onClick={() => setOptMode(modeKey)}
                      data-testid={`opt-mode-${modeKey}`}
                      aria-pressed={optMode === modeKey}
                      className={`rounded px-1.5 py-1 font-medium transition-colors ${
                        optMode === modeKey
                          ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "text-[var(--muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {storeBreakdown.length > 0 ? (
                <div className="space-y-1.5 border-t border-[var(--border)] pt-2.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--muted)]">
                    Store Split
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {storeBreakdown.map((st) => (
                      <li key={st.retailerId} className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-[var(--text-secondary)]">
                          <RetailerLogo retailerId={st.retailerId} name={st.name} size={16} />
                          <span className="truncate">{st.name}</span>
                          <span className="font-mono-spec text-[10px] text-[var(--muted)]">
                            ({st.count})
                          </span>
                        </span>
                        <span
                          data-price
                          className="shrink-0 font-mono-spec tabular-nums text-[var(--text)]"
                        >
                          {formatINR(st.total)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {activeOpt.uncoveredPartIds.length > 0 ? (
                <p
                  data-testid="optimizer-uncovered"
                  className="font-mono-spec text-[11px] text-[var(--status-warn)]"
                >
                  {activeOpt.uncoveredPartIds.length} item(s) unavailable in this mode.
                </p>
              ) : null}
              <p className="text-[11px] text-[var(--muted)]">
                Shipping not included · live in-stock Indian offers only.
              </p>
            </div>
          ) : (
            <p className="border-t border-[var(--border)] pt-3 text-xs leading-relaxed text-[var(--muted)]">
              Live prices across 14 Indian PC retailers with split, best-2, or single-store cart
              optimization.
            </p>
          )}
        </aside>
      </div>

      <BuildMarkupModal
        open={markupModalOpen}
        initialTab={markupInitialTab}
        onClose={() => setMarkupModalOpen(false)}
        exports={markupExports}
        onDownloadPng={handleDownloadPng}
        downloadingPng={downloadingPng}
        onPrintPdf={handlePrintPdf}
      />

      <BuildHistoryModal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        history={history}
        catalogById={catalogById}
        onRestore={(entryId) => {
          restoreFromHistory(entryId);
          setHistoryModalOpen(false);
        }}
        onClearHistory={clearHistory}
      />
    </div>
  );
}
