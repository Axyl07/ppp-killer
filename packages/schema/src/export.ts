import { CATEGORY_LABELS, type PartCategory } from "./constants.ts";
import { formatINR } from "./format.ts";

export interface BuildExportRow {
  category: PartCategory;
  name: string;
  qty?: number;
  storeName: string;
  priceInr: number | null;
  url?: string;
}

export interface BuildExportInput {
  title?: string;
  rows: readonly BuildExportRow[];
  totalInr: number;
  dcPeakW: number;
  psuWattageW?: number | null;
  upsSummary?: string;
  compatSummary: string;
  compatibilityNotes?: readonly string[];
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
 * Part · Selection · Store · Price + total row + wattage + compatibility notes + link.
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
    const storeRaw = escapePipe(row.storeName || "—");
    const store = row.url && row.storeName ? `[${storeRaw}](${row.url})` : storeRaw;
    const price = row.priceInr !== null ? formatINR(row.priceInr) : "Unavailable";
    lines.push(`| ${label} | ${sel} | ${store} | ${price} |`);
  }

  lines.push(`| **Total** | | | **${formatINR(input.totalInr)}** |`);
  lines.push("");

  const wattLine = input.psuWattageW
    ? `${input.dcPeakW} W peak / ${input.psuWattageW} W PSU`
    : `${input.dcPeakW} W peak`;
  lines.push(`- **Estimated Peak Load:** ${wattLine}`);
  if (input.upsSummary) {
    lines.push(`- **UPS Sizing:** ${input.upsSummary}`);
  }
  lines.push(`- **Compatibility:** ${input.compatSummary}`);
  lines.push(`- **RigCraft IN Link:** ${input.shareUrl}`);

  if (input.compatibilityNotes && input.compatibilityNotes.length > 0) {
    lines.push("", "**Compatibility Notes:**");
    for (const note of input.compatibilityNotes) {
      lines.push(`- ${note}`);
    }
  }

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
  const upsPart = input.upsSummary ? ` | UPS: ${input.upsSummary}` : "";
  lines.push(`Peak Load: ${wattLine}${upsPart} | Compatibility: ${input.compatSummary}`);
  lines.push(`Build Link: ${input.shareUrl}`);

  if (input.compatibilityNotes && input.compatibilityNotes.length > 0) {
    lines.push("", "Compatibility Notes:");
    for (const note of input.compatibilityNotes) {
      lines.push(`- ${note}`);
    }
  }

  return lines.join("\n");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeCsv(text: string): string {
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Generates BBCode markup suited for Indian PC hardware forums (TechEnclave, Digit, LTT).
 */
export function exportBuildBBCode(input: BuildExportInput): string {
  const lines: string[] = [];
  if (input.title) {
    lines.push(`[b]${input.title}[/b]`, "");
  }
  lines.push(`[url=${input.shareUrl}]RigCraft IN Part List[/url]`, "");
  lines.push("[table]");
  lines.push("[tr][th]Component[/th][th]Selection[/th][th]Store[/th][th]Price[/th][/tr]");

  for (const row of input.rows) {
    const label = CATEGORY_LABELS[row.category];
    const sel = formatSelectionLabel(row);
    const store =
      row.url && row.storeName ? `[url=${row.url}]${row.storeName}[/url]` : row.storeName || "—";
    const price = row.priceInr !== null ? formatINR(row.priceInr) : "Unavailable";
    lines.push(
      `[tr][td][b]${label}[/b][/td][td]${sel}[/td][td]${store}[/td][td]${price}[/td][/tr]`,
    );
  }

  lines.push(
    `[tr][td][b]Total[/b][/td][td][/td][td][/td][td][b]${formatINR(input.totalInr)}[/b][/td][/tr]`,
  );
  lines.push("[/table]", "");

  const wattLine = input.psuWattageW
    ? `${input.dcPeakW} W peak / ${input.psuWattageW} W PSU`
    : `${input.dcPeakW} W peak`;
  lines.push(`[b]Estimated Peak Load:[/b] ${wattLine}`);
  if (input.upsSummary) {
    lines.push(`[b]UPS Sizing:[/b] ${input.upsSummary}`);
  }
  lines.push(`[b]Compatibility:[/b] ${input.compatSummary}`);

  if (input.compatibilityNotes && input.compatibilityNotes.length > 0) {
    lines.push("", "[b]Compatibility Notes:[/b]", "[list]");
    for (const note of input.compatibilityNotes) {
      lines.push(`[*] ${note}`);
    }
    lines.push("[/list]");
  }

  return lines.join("\n");
}

/**
 * Generates clean HTML table markup for blogs, documentation, or Notion embeds.
 */
export function exportBuildHtmlTable(input: BuildExportInput): string {
  const rowsHtml = input.rows
    .map((row) => {
      const label = escapeHtml(CATEGORY_LABELS[row.category]);
      const sel = escapeHtml(formatSelectionLabel(row));
      const storeText = escapeHtml(row.storeName || "—");
      const storeCell =
        row.url && row.storeName ? `<a href="${escapeHtml(row.url)}">${storeText}</a>` : storeText;
      const price = escapeHtml(row.priceInr !== null ? formatINR(row.priceInr) : "Unavailable");
      return `    <tr><td><strong>${label}</strong></td><td>${sel}</td><td>${storeCell}</td><td align="right">${price}</td></tr>`;
    })
    .join("\n");

  const notesHtml =
    input.compatibilityNotes && input.compatibilityNotes.length > 0
      ? `\n  <ul>\n${input.compatibilityNotes.map((n) => `    <li>${escapeHtml(n)}</li>`).join("\n")}\n  </ul>`
      : "";

  const wattLine = input.psuWattageW
    ? `${input.dcPeakW} W peak / ${input.psuWattageW} W PSU`
    : `${input.dcPeakW} W peak`;

  return [
    `<p><strong><a href="${escapeHtml(input.shareUrl)}">${escapeHtml(input.title || "RigCraft IN PC Build")}</a></strong></p>`,
    "<table>",
    "  <thead>",
    '    <tr><th align="left">Component</th><th align="left">Selection</th><th align="left">Store</th><th align="right">Price</th></tr>',
    "  </thead>",
    "  <tbody>",
    rowsHtml,
    "  </tbody>",
    "  <tfoot>",
    `    <tr><td colspan="3"><strong>Total</strong></td><td align="right"><strong>${escapeHtml(formatINR(input.totalInr))}</strong></td></tr>`,
    "  </tfoot>",
    "</table>",
    `<p><strong>Peak Load:</strong> ${escapeHtml(wattLine)}${input.upsSummary ? ` | <strong>UPS:</strong> ${escapeHtml(input.upsSummary)}` : ""} | <strong>Compatibility:</strong> ${escapeHtml(input.compatSummary)}</p>${notesHtml}`,
  ].join("\n");
}

/**
 * Generates RFC-4180 CSV export for Excel / Google Sheets.
 */
export function exportBuildCsv(input: BuildExportInput): string {
  const lines: string[] = ["Component,Selection,Qty,Store,Price (INR),Store URL"];
  for (const row of input.rows) {
    lines.push(
      [
        escapeCsv(CATEGORY_LABELS[row.category]),
        escapeCsv(row.name),
        String(row.qty ?? 1),
        escapeCsv(row.storeName || ""),
        row.priceInr !== null ? String(row.priceInr) : "",
        escapeCsv(row.url || ""),
      ].join(","),
    );
  }
  lines.push(["Total", "", "", "", String(input.totalInr), escapeCsv(input.shareUrl)].join(","));
  return lines.join("\n");
}
