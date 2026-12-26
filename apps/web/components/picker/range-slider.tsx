"use client";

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
  if (max <= min) return null;

  const low = Math.max(min, Math.min(value[0], max));
  const high = Math.max(low, Math.min(value[1], max));
  const span = Math.max(step, max - min);
  const leftPct = ((low - min) / span) * 100;
  const rightPct = ((high - min) / span) * 100;
  const isFiltered = low > min || high < max;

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

      <div className="relative flex h-5 items-center">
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
          className={`rig-range-thumb pointer-events-none absolute inset-0 h-5 w-full appearance-none bg-transparent ${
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
          className="rig-range-thumb pointer-events-none absolute inset-0 z-10 h-5 w-full appearance-none bg-transparent"
        />
      </div>
    </div>
  );
}
