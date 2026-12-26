"use client";

import { formatINR, formatINRCompact, type PartCategory } from "@rig/schema";
import { Check, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { RetailerLogo } from "@/components/ui/media-badges";
import type { HistoryRange, PartDetailData, PartHistoryPayload } from "@/lib/part-history-server";
import { useBuildStore } from "@/lib/store";

const CHART_W = 600;
const CHART_H = 180;
const PAD_X = 8;
const PAD_Y = 12;

function buildStepPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  const first = points[0];
  if (!first) return "";
  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i];
    const prev = points[i - 1];
    if (!pt || !prev) continue;
    d += ` H ${pt.x.toFixed(1)} V ${pt.y.toFixed(1)}`;
  }
  return d;
}

function formatIstShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date)} IST`;
}

export function PartDetailClient({ data }: { data: PartDetailData }) {
  const router = useRouter();
  const selectPart = useBuildStore((s) => s.selectPart);

  const [range, setRange] = useState<HistoryRange>(data.history.range);
  const [history, setHistory] = useState<PartHistoryPayload>(data.history);
  const [loadingRange, setLoadingRange] = useState(false);

  const handleRangeChange = async (nextRange: HistoryRange) => {
    if (nextRange === range) return;
    setRange(nextRange);
    setLoadingRange(true);
    try {
      const res = await fetch(
        `/api/parts/${encodeURIComponent(data.part.id)}/history?range=${nextRange}`,
      );
      if (res.ok) {
        const nextPayload = (await res.json()) as PartHistoryPayload;
        setHistory(nextPayload);
      }
    } finally {
      setLoadingRange(false);
    }
  };

  const handleAddToBuild = () => {
    selectPart(data.part.category as PartCategory, data.part.id);
    router.push("/build");
  };

  const chartGeometry = useMemo(() => {
    const days = history.days;
    const validPrices: number[] = [];
    for (const pt of days) {
      if (pt.min !== null) validPrices.push(pt.min);
      if (pt.minAny !== null) validPrices.push(pt.minAny);
    }
    if (days.length === 0 || validPrices.length === 0) {
      return null;
    }

    const rawMin = Math.min(...validPrices);
    const rawMax = Math.max(...validPrices);
    const span = Math.max(1000, rawMax - rawMin);
    const yMin = Math.max(0, Math.floor((rawMin - span * 0.1) / 500) * 500);
    const yMax = Math.ceil((rawMax + span * 0.1) / 500) * 500;
    const ySpan = Math.max(1, yMax - yMin);

    const innerW = CHART_W - PAD_X * 2;
    const innerH = CHART_H - PAD_Y * 2;

    const toX = (i: number) =>
      days.length === 1 ? PAD_X + innerW / 2 : PAD_X + (i / (days.length - 1)) * innerW;
    const toY = (price: number) => PAD_Y + innerH - ((price - yMin) / ySpan) * innerH;

    const inStockPts: Array<{ x: number; y: number }> = [];
    const anyStockPts: Array<{ x: number; y: number }> = [];

    days.forEach((pt, idx) => {
      const x = toX(idx);
      if (pt.min !== null) inStockPts.push({ x, y: toY(pt.min) });
      if (pt.minAny !== null) anyStockPts.push({ x, y: toY(pt.minAny) });
    });

    const yTicks = [yMax, Math.round((yMin + yMax) / 2), yMin];
    const firstDate = days[0]?.d ?? "";
    const midDate = days[Math.floor(days.length / 2)]?.d ?? "";
    const lastDate = days[days.length - 1]?.d ?? "";

    return {
      inStockPath: buildStepPath(inStockPts),
      anyStockPath: buildStepPath(anyStockPts),
      inStockCount: inStockPts.length,
      totalPoints: days.length,
      yTicks: yTicks.map((v) => ({ value: v, y: toY(v) })),
      firstDate,
      midDate,
      lastDate,
    };
  }, [history.days]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="space-y-1">
          <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
            Best Live In-Stock Offer
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {data.bestLivePriceInr !== null ? (
              <span
                data-testid="part-best-price"
                data-price
                className="tabular-nums text-2xl font-semibold text-[var(--text)]"
              >
                {formatINR(data.bestLivePriceInr)}
              </span>
            ) : (
              <span
                data-testid="part-best-price"
                className="text-xl font-semibold text-[var(--muted)]"
              >
                Unavailable
              </span>
            )}
            {history.stats.isAllTimeLow ? (
              <span
                data-testid="badge-all-time-low"
                className="rounded bg-[var(--status-ok-bg)] px-2 py-0.5 font-mono-spec text-xs text-[var(--status-ok)]"
              >
                All-Time Low
              </span>
            ) : history.stats.isLow90d ? (
              <span
                data-testid="badge-low-90d"
                className="rounded bg-[var(--status-ok-bg)] px-2 py-0.5 font-mono-spec text-xs text-[var(--status-ok)]"
              >
                90-Day Low
              </span>
            ) : null}
          </div>
          <div className="font-mono-spec text-xs text-[var(--muted)]">
            {history.stats.low90 !== null
              ? `90d low: ${formatINR(history.stats.low90)}`
              : "90d low: needs >= 30d history"}
            {" · "}
            {history.stats.allTimeLow !== null
              ? `All-time low: ${formatINR(history.stats.allTimeLow)}`
              : "All-time low: needs >= 60d history"}
          </div>
        </div>

        <button
          type="button"
          onClick={handleAddToBuild}
          data-testid="add-to-build-btn"
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-fg)]"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>Add to build</span>
        </button>
      </div>

      <section
        data-layout-check
        aria-label="Indian retailer offers"
        className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
          <h2 className="text-sm font-semibold text-[var(--text)]">Retailer Offers</h2>
          <span className="font-mono-spec text-xs text-[var(--muted)]">
            Live &le; 36 h · Stale 36–96 h · Hidden &gt; 96 h
          </span>
        </div>

        {data.visibleOffers.length === 0 ? (
          <div className="px-4 py-6 text-sm text-[var(--muted)]">
            No live or recent retailer offers available right now.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {data.visibleOffers.map((offer) => {
              const storeName = data.retailers[offer.retailerId]?.name ?? offer.retailerId;
              const isStale = offer.freshness === "stale";
              return (
                <div
                  key={`${offer.retailerId}-${offer.seenAt}`}
                  data-testid={`offer-row-${offer.retailerId}`}
                  data-freshness={offer.freshness}
                  className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1.2fr)_110px_110px_150px_90px] ${
                    isStale ? "bg-[var(--bg)]" : ""
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <RetailerLogo retailerId={offer.retailerId} name={storeName} size={18} />
                    <span
                      className={`text-sm font-medium ${
                        isStale ? "text-[var(--muted)]" : "text-[var(--text)]"
                      }`}
                    >
                      {storeName}
                    </span>
                    {isStale ? (
                      <span className="rounded bg-[var(--status-warn-bg)] px-1.5 py-0.5 font-mono-spec text-[10px] text-[var(--status-warn)]">
                        Stale
                      </span>
                    ) : null}
                  </div>
                  <div className="font-mono-spec text-xs">
                    {offer.stock === "in_stock" ? (
                      <span className={isStale ? "text-[var(--muted)]" : "text-[var(--status-ok)]"}>
                        In stock
                      </span>
                    ) : (
                      <span className="text-[var(--muted)]">Out of stock</span>
                    )}
                  </div>
                  <div
                    data-price
                    className={`tabular-nums text-right text-sm font-semibold ${
                      isStale ? "text-[var(--muted)]" : "text-[var(--text)]"
                    }`}
                  >
                    {formatINR(offer.priceInr)}
                  </div>
                  <div className="hidden font-mono-spec text-xs text-[var(--muted)] sm:block">
                    {formatIstShort(offer.seenAt)}
                  </div>
                  <div className="flex justify-end">
                    <a
                      href={offer.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
                    >
                      <span>Store</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section
        data-layout-check
        data-testid="price-history-chart"
        aria-label="Price history"
        className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">Price History (IST Daily)</h2>
            <p className="font-mono-spec text-xs text-[var(--muted)]">
              {history.days.length} day{history.days.length === 1 ? "" : "s"} in view ·{" "}
              {history.stats.historyDays} in-stock day
              {history.stats.historyDays === 1 ? "" : "s"} recorded
            </p>
          </div>
          <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5 text-xs">
            {(["30d", "90d", "all"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleRangeChange(r)}
                data-testid={`range-${r}`}
                aria-pressed={range === r}
                className={`rounded px-2.5 py-1 font-mono-spec ${
                  range === r
                    ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                    : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                {r === "all" ? "All" : r}
              </button>
            ))}
          </div>
        </div>

        {loadingRange ? (
          <div className="py-10 text-center text-xs text-[var(--muted)]">Loading range...</div>
        ) : !chartGeometry ? (
          <div className="py-10 text-center text-xs text-[var(--muted)]">
            No price history recorded for this range yet.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-[54px_minmax(0,1fr)] items-stretch gap-2">
              <div className="flex flex-col justify-between py-2 text-right font-mono-spec text-[11px] tabular-nums text-[var(--muted)]">
                {chartGeometry.yTicks.map((tick) => (
                  <span key={tick.value}>{formatINRCompact(tick.value)}</span>
                ))}
              </div>
              <svg
                viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                preserveAspectRatio="none"
                role="img"
                aria-label={`Price history chart for ${data.part.name} (${range})`}
                className="h-[170px] w-full sm:h-[200px]"
              >
                {chartGeometry.yTicks.map((tick) => (
                  <line
                    key={tick.value}
                    x1={PAD_X}
                    x2={CHART_W - PAD_X}
                    y1={tick.y}
                    y2={tick.y}
                    stroke="var(--border)"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}

                {chartGeometry.anyStockPath ? (
                  <path
                    d={chartGeometry.anyStockPath}
                    fill="none"
                    stroke="var(--muted)"
                    strokeWidth="1.25"
                    strokeDasharray="4 3"
                    opacity="0.55"
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null}

                <path
                  data-testid="chart-step-path"
                  data-points={chartGeometry.totalPoints}
                  d={chartGeometry.inStockPath || chartGeometry.anyStockPath}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </div>
            <div className="grid grid-cols-3 pl-[62px] font-mono-spec text-[11px] text-[var(--muted)]">
              <span>{chartGeometry.firstDate}</span>
              <span className="text-center">{chartGeometry.midDate}</span>
              <span className="text-right">{chartGeometry.lastDate}</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
