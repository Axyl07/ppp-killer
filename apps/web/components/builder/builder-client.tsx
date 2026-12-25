"use client";

import { evaluateBuild, resolveBuild } from "@rig/engine";
import {
  type CartItem,
  type OptimizerMode,
  optimizeAllModes,
  type PricedOffer,
} from "@rig/pricing";
import {
  type BuildV1,
  CATEGORY_LABELS,
  CORE_CATEGORIES,
  decodeBuildFromUrlParam,
  encodeBuildToUrlParam,
  formatINR,
  type PartByCategory,
  type PartCategory,
  SECONDARY_CATEGORIES,
} from "@rig/schema";
import { Check, ChevronDown, ExternalLink, Link2, Plus, Share2, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CompatPanel } from "@/components/compat/compat-panel";
import { ProductThumb, RetailerLogo } from "@/components/ui/media-badges";
import { useCatalog } from "@/lib/catalog-client";
import type { CatalogSnapshotPart } from "@/lib/catalog-types";
import { formatKeySpec } from "@/lib/format-spec";
import {
  hasAnySelectedParts,
  isSingleSlot,
  type MultiSlot,
  type SingleSlot,
  useBuildStore,
} from "@/lib/store";

export function BuilderClient({
  initialEncodedLink = null,
}: {
  initialEncodedLink?: string | null;
}) {
  const router = useRouter();

  const build = useBuildStore((s) => s.build);
  const hydrated = useBuildStore((s) => s.hydrated);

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
  const removeSinglePart = useBuildStore((s) => s.removeSinglePart);
  const removeMultiPart = useBuildStore((s) => s.removeMultiPart);
  const setMultiQty = useBuildStore((s) => s.setMultiQty);
  const replaceBuild = useBuildStore((s) => s.replaceBuild);
  const clearBuild = useBuildStore((s) => s.clearBuild);

  const [copiedLink, setCopiedLink] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [optMode, setOptMode] = useState<OptimizerMode>("split");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    build: BuildV1;
    droppedCount: number;
  } | null>(null);
  const processedParamRef = useRef<string | null>(null);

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

  const encodedParam = useMemo(() => {
    if (!hasAnySelectedParts(build) || idToShortId.size === 0) return "";
    return encodeBuildToUrlParam(build, idToShortId);
  }, [build, idToShortId]);

  const handleCopyLink = async () => {
    if (!encodedParam) return;
    const url = `${window.location.origin}/build?l=${encodedParam}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setToastMsg(`Build link: ${url}`);
    }
  };

  const handleShareBuild = async () => {
    if (!hasAnySelectedParts(build) || sharing) return;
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
      router.push(data.url);
    } finally {
      setSharing(false);
    }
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
      };
    }
    if (evaluation.status === "errors") {
      const n = evaluation.issues.filter((i) => i.severity === "error").length;
      return {
        label: `${n} ${n === 1 ? "error" : "errors"}`,
        cls: "bg-[var(--status-err-bg)] text-[var(--status-err)]",
      };
    }
    if (evaluation.status === "warnings") {
      if (evaluation.unverifiedCount > 0) {
        return {
          label: `${evaluation.unverifiedCount} unverified`,
          cls: "bg-[var(--surface-elevated)] text-[var(--muted)]",
        };
      }
      const w = evaluation.issues.filter((i) => i.severity === "warning").length;
      return {
        label: `${w} ${w === 1 ? "warning" : "warnings"}`,
        cls: "bg-[var(--status-warn-bg)] text-[var(--status-warn)]",
      };
    }
    return {
      label: "Compatible",
      cls: "bg-[var(--status-ok-bg)] text-[var(--status-ok)]",
    };
  }, [evaluation]);

  const rawWattagePct = useMemo(() => {
    const denom = evaluation.power.psuWattageW ?? evaluation.power.recommendedPsuW;
    if (!denom || denom <= 0) return 0;
    return Math.round((evaluation.power.dcPeakW / denom) * 100);
  }, [evaluation.power]);
  const wattageBarWidth = Math.min(100, rawWattagePct);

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

  const renderSlotRows = (category: PartCategory, optionalLabel: string) => {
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
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 md:grid-cols-[125px_minmax(0,1.5fr)_130px_92px_140px_104px] md:gap-3"
        >
          <div className="text-sm font-medium text-[var(--text)]">{CATEGORY_LABELS[category]}</div>

          {part && isUncovered ? (
            <div
              data-testid={`row-price-unavailable-${category}`}
              className="text-right font-mono-spec text-xs text-[var(--status-warn)] md:order-4"
            >
              —
            </div>
          ) : (
            <div
              data-price
              className="tabular-nums text-right text-sm text-[var(--text)] md:order-4"
            >
              {part ? formatINR(displayPrice ?? 0) : formatINR(0)}
            </div>
          )}

          <div className="min-w-0 text-xs md:order-2 md:text-sm" data-clip-check>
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
              <span className="text-[var(--muted)]">{optionalLabel}</span>
            )}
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

          <div className="flex items-center justify-end gap-1.5 md:order-6">
            <Link
              href={`/parts/${category}?pick=1`}
              data-testid={`choose-${category}`}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              {part ? (
                <span>Change</span>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Choose</span>
                </>
              )}
            </Link>
            {part ? (
              <button
                type="button"
                onClick={() => removeSinglePart(category as SingleSlot)}
                aria-label={`Remove ${CATEGORY_LABELS[category]}`}
                data-testid={`remove-${category}`}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--status-err)] hover:text-[var(--status-err)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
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
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 md:grid-cols-[125px_minmax(0,1.5fr)_130px_92px_140px_104px] md:gap-3"
        >
          <div className="text-sm font-medium text-[var(--text)]">{CATEGORY_LABELS[category]}</div>
          <div
            data-price
            className="tabular-nums text-right text-sm text-[var(--muted)] md:order-4"
          >
            {formatINR(0)}
          </div>
          <div className="text-xs text-[var(--muted)] md:order-2 md:text-sm" data-clip-check>
            {optionalLabel}
          </div>
          <div className="hidden font-mono-spec text-xs text-[var(--muted)] md:order-3 md:block">
            —
          </div>
          <div className="hidden text-xs text-[var(--muted)] md:order-5 md:block">—</div>
          <div className="text-right md:order-6">
            <Link
              href={`/parts/${category}?pick=1`}
              data-testid={`choose-${category}`}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Choose</span>
            </Link>
          </div>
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
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3 md:grid-cols-[125px_minmax(0,1.5fr)_130px_92px_140px_104px] md:gap-3"
        >
          <div className="text-sm font-medium text-[var(--text)]">
            {idx === 0 ? CATEGORY_LABELS[category] : ""}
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
              className="tabular-nums text-right text-sm text-[var(--text)] md:order-4"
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
                    className="px-0.5 hover:text-[var(--accent)]"
                  >
                    −
                  </button>
                  <span className="tabular-nums">×{entry.qty}</span>
                  <button
                    type="button"
                    aria-label={`Increase quantity for ${part?.name ?? entry.id}`}
                    onClick={() => setMultiQty(slotKey, entry.id, entry.qty + 1)}
                    className="px-0.5 hover:text-[var(--accent)]"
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

          <div className="flex items-center justify-end gap-1.5 md:order-6">
            {idx === entries.length - 1 ? (
              <Link
                href={`/parts/${category}?pick=1`}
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
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--status-err)] hover:text-[var(--status-err)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      );
    });
  };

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
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
          <span
            data-testid="core-count-pill"
            className="rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono-spec tabular-nums"
          >
            {coreSelectedCount} / 8 core selected
          </span>
          {encodedParam ? (
            <>
              <button
                type="button"
                onClick={handleShareBuild}
                disabled={sharing}
                data-testid="share-build-btn"
                className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-2.5 py-1 font-semibold text-[var(--accent-fg)] disabled:opacity-60"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{sharing ? "Sharing..." : "Share"}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                data-testid="copy-link-btn"
                data-encoded-link={encodedParam}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
                    <span>Copied link</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </>
          ) : null}
          {hasAnySelectedParts(build) ? (
            <button
              type="button"
              onClick={clearBuild}
              data-testid="clear-build-btn"
              className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--muted)] hover:border-[var(--status-err)] hover:text-[var(--status-err)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          ) : null}
        </div>
      </div>

      {toastMsg ? (
        <div
          role="status"
          data-testid="builder-toast"
          className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 text-xs text-[var(--text)]"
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
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-4 py-3 text-sm"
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

      <div
        data-testid="mobile-total-bar"
        data-layout-check
        className="sticky top-0 z-10 flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 lg:hidden"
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

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
        <div className="space-y-4">
          <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            <div className="hidden grid-cols-[125px_minmax(0,1.5fr)_130px_92px_140px_104px] gap-3 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 font-mono-spec text-[11px] uppercase tracking-wider text-[var(--muted)] md:grid">
              <span>Component</span>
              <span>Selection</span>
              <span>Key Spec</span>
              <span className="text-right">Price</span>
              <span>Store</span>
              <span className="text-right">Action</span>
            </div>

            <div className="divide-y divide-[var(--border)]">
              {CORE_CATEGORIES.map((category) => renderSlotRows(category, "No part selected"))}
            </div>
          </div>

          <details
            data-testid="secondary-slots"
            open={secondarySelectedCount > 0 ? true : undefined}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)]"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-[var(--text)]">
              <span className="flex items-center gap-2">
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
              {SECONDARY_CATEGORIES.map((category) => renderSlotRows(category, "Optional"))}
            </div>
          </details>

          <CompatPanel issues={evaluation.issues} />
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
            <span
              data-testid="summary-total-price"
              data-price
              className="tabular-nums text-xl font-semibold text-[var(--text)]"
            >
              {formatINR(totalPriceInr)}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted)]">Compatibility</span>
              <span
                data-testid="summary-compat-pill"
                className={`rounded px-2 py-0.5 font-mono-spec ${compatBadge.cls}`}
              >
                {compatBadge.label}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Estimated Peak Load</span>
                <span
                  data-testid="summary-wattage"
                  className="font-mono-spec tabular-nums text-[var(--text)]"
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
            <div className="space-y-2 border-t border-[var(--border)] pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--muted)]">Cart Optimizer</span>
                <span
                  data-testid="optimizer-stores-count"
                  className="font-mono-spec text-[11px] text-[var(--text-secondary)]"
                >
                  {activeOpt.storesUsed.length}{" "}
                  {activeOpt.storesUsed.length === 1 ? "store" : "stores"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5 text-[11px]">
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
                    className={`rounded px-1.5 py-1 font-medium ${
                      optMode === modeKey
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "text-[var(--muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {activeOpt.uncoveredPartIds.length > 0 ? (
                <p
                  data-testid="optimizer-uncovered"
                  className="font-mono-spec text-[11px] text-[var(--status-warn)]"
                >
                  {activeOpt.uncoveredPartIds.length} item(s) unavailable in this mode.
                </p>
              ) : null}
              <p className="text-[11px] text-[var(--muted)]">
                Shipping not included · live in-stock offers only.
              </p>
            </div>
          ) : (
            <p className="border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
              Prices reflect lowest in-stock Indian retailer offers across split, best-2, or
              single-store carts.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
