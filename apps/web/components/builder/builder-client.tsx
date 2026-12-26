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
  createEmptyBuild,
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
import { useStickyViewportHeight } from "@/lib/use-sticky-viewport-height";

const ADD_SLOT_LABELS: Record<PartCategory, string> = {
  cpu: "Add CPU",
  cpu_cooler: "Add Cooler",
  motherboard: "Add Motherboard",
  memory: "Add RAM",
  storage: "Add Storage",
  gpu: "Add GPU",
  case: "Add Case",
  psu: "Add PSU",
  ups: "Add UPS",
  monitor: "Add Monitor",
};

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

const PLATFORM_SLOTS: readonly PartCategory[] = ["cpu", "cpu_cooler", "motherboard", "memory"];
const CHASSIS_SLOTS: readonly PartCategory[] = ["gpu", "storage", "case", "psu"];

const EMPTY_PROMPTS: Record<PartCategory, string> = {
  cpu: "Pick a processor to anchor socket & memory support",
  cpu_cooler: "Air tower or liquid AIO matched to your CPU",
  motherboard: "Chipset, RAM slots, Wi-Fi & M.2 expansion",
  memory: "DDR4 / DDR5 kits with First Word Latency metrics",
  gpu: "Checked against case length & PSU power cables",
  storage: "NVMe Gen4/Gen5 & SATA drives",
  case: "Verified for GPU length, cooler height & radiator bays",
  psu: "ATX 3.0/3.1 wattage headroom & connector check",
  ups: "Active-PFC pure-sine battery backup for Indian power",
  monitor: "Optional display included in AC UPS power sizing",
};

const EMPTY_SSR_BUILD: BuildV1 = createEmptyBuild();
const EMPTY_SSR_HISTORY: readonly never[] = [];

export function BuilderClient({
  initialEncodedLink = null,
}: {
  initialEncodedLink?: string | null;
}) {
  const router = useRouter();

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const storeBuild = useBuildStore((s) => s.build);
  const storeHistory = useBuildStore((s) => s.history);
  const hydrated = useBuildStore((s) => s.hydrated);
  const build = mounted ? storeBuild : EMPTY_SSR_BUILD;
  const history = mounted ? storeHistory : EMPTY_SSR_HISTORY;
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
  const commandRailRef = useRef<HTMLElement>(null);
  useStickyViewportHeight(commandRailRef);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const buildFingerprint = useMemo(() => JSON.stringify(build), [build]);
  useEffect(() => {
    void buildFingerprint;
    setSavedSlug(null);
  }, [buildFingerprint]);

  // Background prefetch unselected categories so every "+ Add" opens instantaneously
  useEffect(() => {
    if (!hydrated) return;
    const it = build.items;
    const priorityOrder: PartCategory[] = [];
    if (!it.cpu) priorityOrder.push("cpu");
    if (!it.cpu_cooler) priorityOrder.push("cpu_cooler");
    if (!it.motherboard) priorityOrder.push("motherboard");
    if (it.memory.length === 0) priorityOrder.push("memory");
    if (!it.gpu) priorityOrder.push("gpu");
    if (it.storage.length === 0) priorityOrder.push("storage");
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

  const linkParam = initialEncodedLink;
  useEffect(() => {
    if (!linkParam || !catalog || !hydrated || !mounted) return;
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

  const compatMeta = useMemo(() => {
    if (evaluation.status === "empty") {
      return {
        label: "Empty build",
        pillCls: "bg-[var(--telemetry-bg)] text-[var(--telemetry)]",
        tileBorder: "border-[var(--border)]",
        tileText: "text-[var(--muted)]",
        summary: "Ready for parts",
        Icon: Info,
      };
    }
    if (evaluation.status === "errors") {
      const n = evaluation.issues.filter((i) => i.severity === "error").length;
      return {
        label: `${n} ${n === 1 ? "error" : "errors"}`,
        pillCls: "bg-[var(--status-err-bg)] text-[var(--status-err)]",
        tileBorder: "border-[var(--status-err)]",
        tileText: "text-[var(--status-err)]",
        summary: `${n} conflict${n === 1 ? "" : "s"} found`,
        Icon: AlertCircle,
      };
    }
    if (evaluation.status === "warnings") {
      if (evaluation.unverifiedCount > 0) {
        return {
          label: `${evaluation.unverifiedCount} unverified`,
          pillCls: "bg-[var(--surface-elevated)] text-[var(--muted)]",
          tileBorder: "border-[var(--status-warn)]",
          tileText: "text-[var(--status-warn)]",
          summary: `${evaluation.unverifiedCount} unverified`,
          Icon: AlertTriangle,
        };
      }
      const w = evaluation.issues.filter((i) => i.severity === "warning").length;
      return {
        label: `${w} ${w === 1 ? "warning" : "warnings"}`,
        pillCls: "bg-[var(--status-warn-bg)] text-[var(--status-warn)]",
        tileBorder: "border-[var(--status-warn)]",
        tileText: "text-[var(--status-warn)]",
        summary: `${w} warning${w === 1 ? "" : "s"}`,
        Icon: AlertTriangle,
      };
    }
    return {
      label: "Compatible",
      pillCls: "bg-[var(--status-ok-bg)] text-[var(--status-ok)]",
      tileBorder: "border-[var(--status-ok)]",
      tileText: "text-[var(--status-ok)]",
      summary: "All checks passed",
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

      if (!part) {
        return (
          <div
            key={category}
            data-testid="build-row"
            data-slot={category}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)]"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg)] text-[var(--muted)]">
                <SlotIcon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1" data-clip-check>
                <div className="text-sm font-medium text-[var(--text)]">
                  {CATEGORY_LABELS[category]}
                </div>
                <div className="break-words text-xs text-[var(--muted)]">
                  {EMPTY_PROMPTS[category]}
                </div>
              </div>
            </div>

            <Link
              href={`/parts/${category}?pick=1`}
              onMouseEnter={() => warmCategory(category)}
              onFocus={() => warmCategory(category)}
              data-testid={`choose-${category}`}
              className="no-print inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{ADD_SLOT_LABELS[category]}</span>
            </Link>
          </div>
        );
      }

      return (
        <div
          key={category}
          data-testid="build-row"
          data-slot={category}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-l-2 border-l-[var(--accent)] px-4 py-3 transition-colors hover:bg-[var(--surface-hover)] md:grid-cols-[minmax(0,1.6fr)_124px_92px_94px]"
        >
          <div className="flex min-w-0 items-center gap-3 overflow-hidden" data-clip-check>
            <ProductThumb
              partId={part.id}
              name={part.name}
              category={part.category}
              imageUrl={part.imageUrl}
              size="md"
            />
            <div className="min-w-0 flex-1 space-y-0.5 overflow-hidden">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-spec text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  {CATEGORY_LABELS[category]}
                </span>
                {part.specConfidence === "unverified" ? (
                  <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.2 font-mono-spec text-[10px] text-[var(--muted)]">
                    Unverified specs
                  </span>
                ) : null}
              </div>
              <Link
                href={`/parts/${category}/${part.id}`}
                className="block break-words [overflow-wrap:anywhere] text-sm font-medium leading-snug text-[var(--text)] hover:text-[var(--accent)]"
              >
                {part.name}
              </Link>
              <div className="break-words font-mono-spec text-[11px] text-[var(--muted)]">
                {formatKeySpec(part)}
              </div>
            </div>
          </div>

          <div className="hidden min-w-0 overflow-hidden text-xs text-[var(--muted)] md:block">
            {storeUrl && storeId ? (
              <a
                href={storeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--telemetry)]"
              >
                <RetailerLogo retailerId={storeId} name={storeName} size={16} />
                <span className="truncate">{storeName}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            ) : (
              <span>{storeName}</span>
            )}
          </div>

          {isUncovered ? (
            <div
              data-testid={`row-price-unavailable-${category}`}
              className="text-right font-mono-spec text-xs text-[var(--status-warn)]"
            >
              —
            </div>
          ) : (
            <div
              data-price
              className="tabular-nums text-right text-sm font-semibold text-[var(--text)]"
            >
              {formatINR(displayPrice ?? 0)}
            </div>
          )}

          <div className="no-print col-span-2 flex items-center justify-end gap-1.5 md:col-span-1">
            <Link
              href={`/parts/${category}?pick=1`}
              onMouseEnter={() => warmCategory(category)}
              onFocus={() => warmCategory(category)}
              data-testid={`choose-${category}`}
              className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              Swap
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
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-hover)]"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg)] text-[var(--muted)]">
              <SlotIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1" data-clip-check>
              <div className="text-sm font-medium text-[var(--text)]">
                {CATEGORY_LABELS[category]}
              </div>
              <div className="break-words text-xs text-[var(--muted)]">
                {EMPTY_PROMPTS[category]}
              </div>
            </div>
          </div>

          <Link
            href={`/parts/${category}?pick=1`}
            onMouseEnter={() => warmCategory(category)}
            onFocus={() => warmCategory(category)}
            data-testid={`choose-${category}`}
            className="no-print inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add {CATEGORY_LABELS[category].split(" ")[0]}</span>
          </Link>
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
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-l-2 border-l-[var(--accent)] px-4 py-3 transition-colors hover:bg-[var(--surface-hover)] md:grid-cols-[minmax(0,1.6fr)_124px_92px_94px]"
        >
          <div className="flex min-w-0 items-center gap-3 overflow-hidden" data-clip-check>
            {part ? (
              <ProductThumb
                partId={part.id}
                name={part.name}
                category={part.category}
                imageUrl={part.imageUrl}
                size="md"
              />
            ) : null}
            <div className="min-w-0 flex-1 space-y-0.5 overflow-hidden">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-spec text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  {CATEGORY_LABELS[category]}
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-1.5 py-0.2 font-mono-spec text-[10px] text-[var(--text-secondary)]">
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
              {part ? (
                <Link
                  href={`/parts/${category}/${part.id}`}
                  className="block break-words [overflow-wrap:anywhere] text-sm font-medium leading-snug text-[var(--text)] hover:text-[var(--accent)]"
                >
                  {part.name}
                </Link>
              ) : (
                <span className="block break-words [overflow-wrap:anywhere] text-sm font-medium leading-snug text-[var(--text)]">
                  {entry.id}
                </span>
              )}
              <div className="break-words font-mono-spec text-[11px] text-[var(--muted)]">
                {part ? formatKeySpec(part) : "—"}
              </div>
            </div>
          </div>

          <div className="hidden min-w-0 overflow-hidden text-xs text-[var(--muted)] md:block">
            {storeUrl && storeId ? (
              <a
                href={storeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--telemetry)]"
              >
                <RetailerLogo retailerId={storeId} name={storeName} size={16} />
                <span className="truncate">{storeName}</span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            ) : (
              <span>{storeName}</span>
            )}
          </div>

          {isUncovered ? (
            <div
              data-testid={`row-price-unavailable-${category}-${entry.id}`}
              className="text-right font-mono-spec text-xs text-[var(--status-warn)]"
            >
              —
            </div>
          ) : (
            <div
              data-price
              className="tabular-nums text-right text-sm font-semibold text-[var(--text)]"
            >
              {formatINR(linePrice ?? 0)}
            </div>
          )}

          <div className="no-print col-span-2 flex items-center justify-end gap-1.5 md:col-span-1">
            {idx === entries.length - 1 ? (
              <Link
                href={`/parts/${category}?pick=1`}
                onMouseEnter={() => warmCategory(category)}
                onFocus={() => warmCategory(category)}
                data-testid={`choose-${category}`}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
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

  const StatusIcon = compatMeta.Icon;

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

      {/* Original RigCraft Workbench Header + Compact Telemetry Tiles (Not a PCPartPicker top bar) */}
      <section
        data-layout-check
        aria-label="Workbench header and telemetry"
        className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
      >
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono-spec text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                Rig Workbench
              </h1>
              <span
                data-testid="core-count-pill"
                className="whitespace-nowrap rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono-spec text-[11px] tabular-nums text-[var(--text-secondary)]"
              >
                {coreSelectedCount} / 8 core selected
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Pencil className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
              <input
                type="text"
                value={build.name ?? ""}
                onChange={(e) => setBuildName(e.target.value)}
                maxLength={60}
                aria-label="Build title"
                placeholder="Untitled Indian PC Rig (click to rename)..."
                data-testid="build-name-input"
                className="w-full max-w-lg rounded border border-transparent bg-transparent px-1 py-0.5 text-lg font-semibold tracking-tight text-[var(--text)] placeholder:text-[var(--muted)] hover:border-[var(--border)] focus:border-[var(--accent)] focus:bg-[var(--bg)] focus:outline-none sm:text-xl"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryModalOpen(true)}
              data-testid="open-history-btn"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>History</span>
              {history.length > 0 ? (
                <span className="rounded bg-[var(--accent-soft)] px-1.5 font-mono-spec text-[10px] font-semibold text-[var(--accent)] tabular-nums">
                  {history.length}
                </span>
              ) : null}
            </button>

            {hasParts ? (
              <button
                type="button"
                onClick={clearBuild}
                data-testid="clear-build-btn"
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] transition-colors hover:border-[var(--status-err)] hover:text-[var(--status-err)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* 4 Telemetry Stat Tiles */}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div
            data-testid="compat-status-banner"
            className={`rounded-lg border bg-[var(--bg)] px-3.5 py-2.5 ${compatMeta.tileBorder}`}
          >
            <div className="font-mono-spec text-[10px] uppercase tracking-wider text-[var(--muted)]">
              Compatibility
            </div>
            <div
              className={`mt-1 flex items-center gap-1.5 text-xs font-semibold ${compatMeta.tileText}`}
            >
              <StatusIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{compatMeta.summary}</span>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5">
            <div className="flex items-center justify-between font-mono-spec text-[10px] uppercase tracking-wider text-[var(--muted)]">
              <span>Peak Load</span>
              <Zap className="h-3 w-3 text-[var(--telemetry)]" aria-hidden="true" />
            </div>
            <div className="mt-1 font-mono-spec text-xs font-semibold tabular-nums text-[var(--text)]">
              {evaluation.power.dcPeakW} W
              {evaluation.power.psuWattageW
                ? ` / ${evaluation.power.psuWattageW} W PSU`
                : evaluation.power.dcPeakW > 0
                  ? ` (Rec ${evaluation.power.recommendedPsuW}W)`
                  : ""}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5">
            <div className="font-mono-spec text-[10px] uppercase tracking-wider text-[var(--muted)]">
              India UPS Sizing
            </div>
            <div className="mt-1 break-words font-mono-spec text-xs font-semibold leading-snug tabular-nums text-[var(--text)]">
              {recommendedUpsText}
            </div>
          </div>

          <div className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2.5">
            <div className="font-mono-spec text-[10px] uppercase tracking-wider text-[var(--accent)]">
              Best Live Total
            </div>
            <div data-price className="mt-0.5 tabular-nums text-base font-bold text-[var(--text)]">
              {formatINR(totalPriceInr)}
            </div>
          </div>
        </div>
      </section>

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
          {evaluation.power.dcPeakW} W · {compatMeta.label}
        </div>
      </div>

      {/* Main 2-Column Layout: Grouped Architecture Cards (Left) + Cart & Share/Export Rail (Right) */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_316px] lg:items-start">
        <div className="space-y-4">
          {/* Group 1: Compute Platform */}
          <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <span className="font-mono-spec text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                01 · Compute Platform
              </span>
              <span className="font-mono-spec text-[10px] text-[var(--muted)]">
                CPU · Cooler · Motherboard · RAM
              </span>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {PLATFORM_SLOTS.map((category) => renderSlotRows(category))}
            </div>
          </div>

          {/* Group 2: Graphics, Storage & Power */}
          <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <span className="font-mono-spec text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                02 · Graphics, Storage &amp; Chassis
              </span>
              <span className="font-mono-spec text-[10px] text-[var(--muted)]">
                GPU · Storage · Case · PSU
              </span>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {CHASSIS_SLOTS.map((category) => renderSlotRows(category))}
            </div>
          </div>

          {/* Group 3: India Power Backup & Display */}
          <details
            data-testid="secondary-slots"
            open={secondarySelectedCount > 0 ? true : undefined}
            className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]">
              <span className="flex items-center gap-2">
                <BatteryCharging className="h-4 w-4 text-[var(--telemetry)]" aria-hidden="true" />
                <span>03 · Power Backup &amp; Display (UPS, Monitor)</span>
                {secondarySelectedCount > 0 ? (
                  <span className="rounded bg-[var(--telemetry-bg)] px-1.5 py-0.5 font-mono-spec text-[11px] text-[var(--telemetry)]">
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

        {/* Sticky Right Command Rail: Cart Optimizer + Share Link & Multi-Format Export Hub */}
        <aside
          ref={commandRailRef}
          data-testid="build-summary"
          data-layout-check
          aria-label="Build summary, share and export"
          className="print-break-avoid rig-scroll space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1"
        >
          {/* Card 1: Cart Optimizer & Store Split */}
          <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-baseline justify-between border-b border-[var(--border)] pb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Cart Total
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
                  className={`rounded px-2 py-0.5 font-mono-spec font-semibold ${compatMeta.pillCls}`}
                >
                  {compatMeta.label}
                </span>
              </div>

              <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5">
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
                          : "bg-[var(--telemetry)]"
                    }`}
                    style={{ width: `${wattageBarWidth}%` }}
                  />
                </div>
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
                    <span className="font-medium text-[var(--muted)]">Store Strategy</span>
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
                  <ul className="space-y-1.5 border-t border-[var(--border)] pt-2.5 text-xs">
                    {storeBreakdown.map((st) => (
                      <li key={st.retailerId} className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-[var(--text-secondary)]">
                          <RetailerLogo retailerId={st.retailerId} name={st.name} size={15} />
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
                ) : null}

                {activeOpt.uncoveredPartIds.length > 0 ? (
                  <p
                    data-testid="optimizer-uncovered"
                    className="font-mono-spec text-[11px] text-[var(--status-warn)]"
                  >
                    {activeOpt.uncoveredPartIds.length} item(s) unavailable in this mode.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="border-t border-[var(--border)] pt-3 text-xs leading-relaxed text-[var(--muted)]">
                Add parts to compare split, best-2, or single-store carts across 15 Indian
                retailers.
              </p>
            )}
          </div>

          {/* Card 2: Share Link & Multi-Format Export Hub (Relocated from top bar into right rail) */}
          <div className="no-print space-y-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text)]">
                <Share2 className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Share &amp; Export</span>
              </span>
              <button
                type="button"
                onClick={handleShareBuild}
                disabled={!hasParts || sharing}
                data-testid="share-build-btn"
                className="font-mono-spec text-[11px] font-medium text-[var(--accent)] hover:underline disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sharing ? "Saving..." : savedSlug ? `/b/${savedSlug}` : "Mint Short URL"}
              </button>
            </div>

            {/* Permalink Input + Copy + Open */}
            <div className="flex items-center rounded-md border border-[var(--border)] bg-[var(--bg)]">
              <span className="pl-2.5 text-[var(--muted)]">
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
                className="inline-flex h-7 shrink-0 items-center border-l border-[var(--border)] px-2 text-[var(--text-secondary)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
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
                  aria-label="Visit build permalink"
                  data-testid="open-permalink-btn"
                  title="Visit permalink"
                  className="inline-flex h-7 shrink-0 items-center border-l border-[var(--border)] px-2 text-[var(--text-secondary)] hover:text-[var(--accent)]"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ) : null}
            </div>

            {/* Visual Sheet Export Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={!hasParts || downloadingPng}
                data-testid="download-png-btn"
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{downloadingPng ? "Rendering..." : "PNG Sheet"}</span>
              </button>

              <button
                type="button"
                onClick={handlePrintPdf}
                disabled={!hasParts}
                data-testid="print-pdf-btn"
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Print / PDF</span>
              </button>
            </div>

            {/* Markup Format Matrix */}
            <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
                <Code2 className="h-3 w-3" aria-hidden="true" />
                <span>Copy Formatted Markup</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["reddit", "Reddit"],
                    ["plain", "WhatsApp"],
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
                    className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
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
