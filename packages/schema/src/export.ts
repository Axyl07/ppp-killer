import { CATEGORY_LABELS, type PartCategory } from "./constants.ts";
import { formatINR } from "./format.ts";

export interface BuildExportRow {
  category: PartCategory;
  name: string;
  qty?: number;
  storeName: string;
  priceInr: number | null;
}

export interface BuildExportInput {
  title?: string;
  rows: readonly BuildExportRow[];
  totalInr: number;
  dcPeakW: number;
  psuWattageW?: number | null;
  compatSummary: string;
  shareUrl: string;
}

function formatSelectionLabel(row: BuildExportRow): string {
  return row.qty && row.qty > 1 ? `${row.name} (x${row.qty})` : row.name;
}

function escapePipe(text: string): string {
  return text.replace(/\|/g, "\\|");
}

/**
 * Generates a clean Reddit-compatible Markdown table per execution-plan.html §17 M6:
 * Part · Selection · Store · Price + total row + wattage + compatibility line + link.
 */
export function exportBuildRedditMarkdown(input: BuildExportInput): string {
  const lines: string[] = [];
  if (input.title) {
    lines.push(`**${input.title}**`, "");
  }
  lines.push("| Component | Selection | Store | Price |");
  lines.push("| :--- | :--- | :--- | ---: |");

  for (const row of input.rows) {
    const label = CATEGORY_LABELS[row.category];
    const sel = escapePipe(formatSelectionLabel(row));
    const store = escapePipe(row.storeName || "—");
    const price = row.priceInr !== null ? formatINR(row.priceInr) : "Unavailable";
    lines.push(`| ${label} | ${sel} | ${store} | ${price} |`);
  }

  lines.push(`| **Total** | | | **${formatINR(input.totalInr)}** |`);
  lines.push("");

  const wattLine = input.psuWattageW
    ? `${input.dcPeakW} W peak / ${input.psuWattageW} W PSU`
    : `${input.dcPeakW} W peak`;
  lines.push(`- **Estimated Peak Load:** ${wattLine}`);
  lines.push(`- **Compatibility:** ${input.compatSummary}`);
  lines.push(`- **RigCraft IN Link:** ${input.shareUrl}`);

  return lines.join("\n");
}

/**
 * Generates a compact plain-text build list suited for Discord & WhatsApp.
 */
export function exportBuildPlainText(input: BuildExportInput): string {
  const lines: string[] = [];
  lines.push(input.title ? `${input.title} — RigCraft IN` : "RigCraft IN PC Build");
  lines.push("");

  for (const row of input.rows) {
    const label = CATEGORY_LABELS[row.category];
    const sel = formatSelectionLabel(row);
    const price = row.priceInr !== null ? formatINR(row.priceInr) : "Unavailable";
    const storePart = row.storeName && row.storeName !== "—" ? ` (${row.storeName})` : "";
    lines.push(`${label}: ${sel} — ${price}${storePart}`);
  }

  lines.push("");
  const wattLine = input.psuWattageW
    ? `${input.dcPeakW} W / ${input.psuWattageW} W`
    : `${input.dcPeakW} W`;
  lines.push(`Total: ${formatINR(input.totalInr)} (shipping not included)`);
  lines.push(`Peak Load: ${wattLine} | Compatibility: ${input.compatSummary}`);
  lines.push(`Build Link: ${input.shareUrl}`);

  return lines.join("\n");
}
