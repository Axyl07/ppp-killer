export const LOW_90D_MIN_DAYS = 30;
export const ALL_TIME_LOW_MIN_DAYS = 60;

export interface DailyPricePoint {
  d: string;
  min: number | null;
  minAny: number | null;
  n: number;
}

export type PriceBadgeKind = "all_time_low" | "low_90d";

export interface PriceHistoryStats {
  historyDays: number;
  low90: number | null;
  allTimeLow: number | null;
  isLow90d: boolean;
  isAllTimeLow: boolean;
  badges: PriceBadgeKind[];
}

export function computePriceHistoryStats(
  allDays: readonly DailyPricePoint[],
  currentInStockPrice: number | null,
): PriceHistoryStats {
  const validDays = allDays.filter((d) => d.min !== null && d.min > 0);
  const historyDays = validDays.length;

  let low90: number | null = null;
  if (historyDays >= LOW_90D_MIN_DAYS) {
    const latestDateStr = validDays[validDays.length - 1]?.d;
    const cutoff90 = latestDateStr
      ? new Date(Date.parse(`${latestDateStr}T00:00:00Z`) - 90 * 86_400_000)
          .toISOString()
          .slice(0, 10)
      : null;
    const window90 = cutoff90 ? validDays.filter((pt) => pt.d >= cutoff90) : validDays.slice(-90);
    for (const pt of window90) {
      if (pt.min !== null && (low90 === null || pt.min < low90)) {
        low90 = pt.min;
      }
    }
  }

  let allTimeLow: number | null = null;
  if (historyDays >= ALL_TIME_LOW_MIN_DAYS) {
    for (const pt of validDays) {
      if (pt.min !== null && (allTimeLow === null || pt.min < allTimeLow)) {
        allTimeLow = pt.min;
      }
    }
  }

  const isAllTimeLow =
    allTimeLow !== null && currentInStockPrice !== null && currentInStockPrice <= allTimeLow;
  const isLow90d = low90 !== null && currentInStockPrice !== null && currentInStockPrice <= low90;

  const badges: PriceBadgeKind[] = [];
  if (isAllTimeLow) badges.push("all_time_low");
  else if (isLow90d) badges.push("low_90d");

  return {
    historyDays,
    low90,
    allTimeLow,
    isLow90d,
    isAllTimeLow,
    badges,
  };
}
