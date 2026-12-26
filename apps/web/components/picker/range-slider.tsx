"use client";

import { useRef } from "react";

export function DualRangeSlider({
  label,
  min,
  max,
  step = 1,
  value,
  onChange,
  formatValue,
  testIdPrefix,
}: {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: [number, number];
  onChange: (next: [number, number]) => void;
  formatValue: (v: number) => string;
  testIdPrefix?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const activeThumbRef = useRef<"low" | "high" | null>(null);

  if (max <= min) return null;

  const low = Math.max(min, Math.min(value[0], max));
  const high = Math.max(low, Math.min(value[1], max));
  const span = Math.max(step, max - min);
  const leftPct = ((low - min) / span) * 100;
  const rightPct = ((high - min) / span) * 100;
  const isFiltered = low > min || high < max;

  const snapValue = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return low;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const raw = min + ratio * (max - min);
    const snapped = min + Math.round((raw - min) / step) * step;
    return Math.max(min, Math.min(max, Number(snapped.toFixed(4))));
  };

  const applyDrag = (clientX: number, thumb: "low" | "high") => {
    const nextVal = snapValue(clientX);
    if (thumb === "low") {
      onChange([Math.min(nextVal, high), high]);
    } else {
      onChange([low, Math.max(nextVal, low)]);
    }
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const clickedVal = snapValue(e.clientX);
    const distLow = Math.abs(clickedVal - low);
    const distHigh = Math.abs(clickedVal - high);
    const chosen: "low" | "high" =
      distLow < distHigh ? "low" : distHigh < distLow ? "high" : clickedVal <= low ? "low" : "high";
    activeThumbRef.current = chosen;
    e.currentTarget.setPointerCapture(e.pointerId);
    applyDrag(e.clientX, chosen);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeThumbRef.current) return;
    applyDrag(e.clientX, activeThumbRef.current);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeThumbRef.current) {
      activeThumbRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--text-secondary)]">{label}</span>
        {isFiltered ? (
          <button
            type="button"
            onClick={() => onChange([min, max])}
            className="font-mono-spec text-[10px] text-[var(--accent)] hover:underline"
          >
            Reset
          </button>
        ) : null}
      </div>

      <div className="flex items-center justify-between font-mono-spec text-[11px] tabular-nums text-[var(--text)]">
        <span>{formatValue(low)}</span>
        <span>{formatValue(high)}</span>
      </div>

      <div
        ref={trackRef}
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        onPointerUp={handleTrackPointerUp}
        onPointerCancel={handleTrackPointerUp}
        className="relative flex h-6 cursor-pointer touch-none select-none items-center"
      >
        <div className="h-1.5 w-full rounded-full bg-[var(--surface-elevated)]" />
        <div
          className="pointer-events-none absolute h-1.5 rounded-full bg-[var(--accent)]"
          style={{
            left: `${leftPct}%`,
            width: `${Math.max(0, rightPct - leftPct)}%`,
          }}
        />
        <input
          type="range"
          aria-label={`${label} minimum`}
          data-testid={testIdPrefix ? `${testIdPrefix}-min` : undefined}
          min={min}
          max={max}
          step={step}
          value={low}
          onChange={(e) => {
            const nextLow = Math.min(Number(e.target.value), high);
            onChange([nextLow, high]);
          }}
          className={`rig-range-thumb pointer-events-none absolute inset-0 h-6 w-full appearance-none bg-transparent ${
            leftPct > 85 ? "z-20" : "z-10"
          }`}
        />
        <input
          type="range"
          aria-label={`${label} maximum`}
          data-testid={testIdPrefix ? `${testIdPrefix}-max` : undefined}
          min={min}
          max={max}
          step={step}
          value={high}
          onChange={(e) => {
            const nextHigh = Math.max(Number(e.target.value), low);
            onChange([low, nextHigh]);
          }}
          className="rig-range-thumb pointer-events-none absolute inset-0 z-10 h-6 w-full appearance-none bg-transparent"
        />
      </div>
    </div>
  );
}
