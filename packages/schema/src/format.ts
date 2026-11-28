/**
 * Formats a numeric rupee amount using strict Indian numbering (lakhs/crores),
 * e.g. 114850 -> "₹1,14,850", 10000000 -> "₹1,00,00,000", 0 -> "₹0".
 */
export function formatINR(amount: number): string {
  if (!Number.isFinite(amount)) {
    throw new RangeError(`formatINR expected a finite number, received ${amount}`);
  }
  const rounded = Math.round(amount);
  const negative = rounded < 0;
  const digits = Math.abs(rounded).toString();

  if (digits.length <= 3) {
    return `${negative ? "-" : ""}₹${digits}`;
  }

  const lastThree = digits.slice(-3);
  const leading = digits.slice(0, -3);
  const groupedLeading = leading.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}₹${groupedLeading},${lastThree}`;
}

function formatTrimmedDecimal(value: number): string {
  const fixed = value.toFixed(1);
  return fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed;
}

/**
 * Formats a rupee amount compactly for charts, presets, and pills:
 * 120000 -> "₹1.2L", 25000000 -> "₹2.5Cr", 45000 -> "₹45k".
 */
export function formatINRCompact(amount: number): string {
  if (!Number.isFinite(amount)) {
    throw new RangeError(`formatINRCompact expected a finite number, received ${amount}`);
  }
  const negative = amount < 0;
  const abs = Math.abs(amount);
  const prefix = negative ? "-₹" : "₹";

  if (abs >= 10_000_000) {
    return `${prefix}${formatTrimmedDecimal(abs / 10_000_000)}Cr`;
  }
  if (abs >= 100_000) {
    return `${prefix}${formatTrimmedDecimal(abs / 100_000)}L`;
  }
  if (abs >= 1_000) {
    return `${prefix}${formatTrimmedDecimal(abs / 1_000)}k`;
  }
  return formatINR(amount);
}
