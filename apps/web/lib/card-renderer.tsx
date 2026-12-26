import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_NAME, CATEGORY_LABELS, formatINR, type PartCategory } from "@rig/schema";
import { ImageResponse } from "next/og";
import type { HydratedSharedBuild } from "./share-server";

let cachedFonts: { regular: ArrayBuffer; bold: ArrayBuffer } | null = null;

const CATEGORY_COLORS: Record<PartCategory, { accent: string; bg: string; text: string }> = {
  cpu: { accent: "#38bdf8", bg: "#0c2d42", text: "#7dd3fc" },
  cpu_cooler: { accent: "#22d3ee", bg: "#083344", text: "#67e8f9" },
  motherboard: { accent: "#818cf8", bg: "#1e1b4b", text: "#a5b4fc" },
  memory: { accent: "#c084fc", bg: "#2e1065", text: "#d8b4fe" },
  storage: { accent: "#2dd4bf", bg: "#042f2e", text: "#5eead4" },
  gpu: { accent: "#fb7185", bg: "#4c0519", text: "#fda4af" },
  case: { accent: "#fbbf24", bg: "#451a03", text: "#fcd34d" },
  psu: { accent: "#34d399", bg: "#022c22", text: "#6ee7b7" },
  ups: { accent: "#fb923c", bg: "#431407", text: "#fdba74" },
  monitor: { accent: "#60a5fa", bg: "#172554", text: "#93c5fd" },
};

const SEVERITY_COLORS = {
  error: { accent: "#f87171", bg: "#3b1116", label: "ERROR" },
  warning: { accent: "#fbbf24", bg: "#3b2609", label: "WARNING" },
  unverified: { accent: "#94a3b8", bg: "#1e293b", label: "UNVERIFIED" },
  info: { accent: "#38bdf8", bg: "#0c2d42", label: "NOTE" },
} as const;

function loadCardFonts(): { regular: ArrayBuffer; bold: ArrayBuffer } {
  if (cachedFonts) return cachedFonts;
  const fontsDir = join(process.cwd(), "assets/fonts");
  const regBuf = readFileSync(join(fontsDir, "Inter-Regular.ttf"));
  const boldBuf = readFileSync(join(fontsDir, "Inter-Bold.ttf"));
  cachedFonts = {
    regular: regBuf.buffer.slice(regBuf.byteOffset, regBuf.byteOffset + regBuf.byteLength),
    bold: boldBuf.buffer.slice(boldBuf.byteOffset, boldBuf.byteOffset + boldBuf.byteLength),
  };
  return cachedFonts;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

function getStatusPalette(status: HydratedSharedBuild["evaluation"]["status"]) {
  if (status === "errors") {
    return { accent: "#f87171", bg: "#3b1116", border: "#7f1d1d", text: "#fecaca" };
  }
  if (status === "warnings") {
    return { accent: "#fbbf24", bg: "#3b2609", border: "#78350f", text: "#fde68a" };
  }
  return { accent: "#34d399", bg: "#052e1c", border: "#065f46", text: "#a7f3d0" };
}

/**
 * Standard 1200x630 OpenGraph / Twitter social preview card for /b/[slug]/card.png.
 */
export function renderBuildCardResponse(
  shared: HydratedSharedBuild,
  opts?: { download?: boolean },
): ImageResponse {
  const fonts = loadCardFonts();
  const visibleRows = shared.rows.slice(0, 8);
  const extraCount = Math.max(0, shared.rows.length - visibleRows.length);
  const title = shared.build.name?.trim() || "Custom Indian PC Build";
  const statusPalette = getStatusPalette(shared.evaluation.status);

  const headers: Record<string, string> = {
    "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    "CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
  };
  if (opts?.download) {
    headers["Content-Disposition"] = `attachment; filename="rigcraft-${shared.slug}.png"`;
  }

  return new ImageResponse(
    <div
      style={{
        width: "1200px",
        height: "630px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#0b0e14",
        color: "#eef2f9",
        fontFamily: "Inter",
        padding: "36px 44px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          borderBottom: "2px solid #253046",
          paddingBottom: "20px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div
              style={{
                width: "14px",
                height: "14px",
                borderRadius: "3px",
                backgroundColor: "#38bdf8",
              }}
            />
            <span
              style={{
                fontSize: "15px",
                fontWeight: 700,
                color: "#38bdf8",
                letterSpacing: "0.06em",
              }}
            >
              {APP_NAME.toUpperCase()}
            </span>
            <span style={{ fontSize: "14px", color: "#8b9bb4" }}>· /b/{shared.slug}</span>
          </div>
          <span style={{ fontSize: "30px", fontWeight: 700, color: "#eef2f9" }}>
            {truncateText(title, 44)}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            backgroundColor: "#121722",
            border: "1px solid #38bdf8",
            borderRadius: "10px",
            padding: "10px 20px",
            gap: "2px",
          }}
        >
          <span style={{ fontSize: "11px", color: "#7dd3fc", letterSpacing: "0.08em" }}>
            ESTIMATED TOTAL (INR)
          </span>
          <span style={{ fontSize: "34px", fontWeight: 700, color: "#ffffff" }}>
            {formatINR(shared.optimization.totalInr)}
          </span>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "7px",
          marginTop: "16px",
          flexGrow: 1,
        }}
      >
        {visibleRows.map((row) => {
          const catColor = CATEGORY_COLORS[row.category];
          return (
            <div
              key={`${row.category}-${row.partId}`}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                backgroundColor: "#121722",
                border: "1px solid #253046",
                borderLeft: `4px solid ${catColor.accent}`,
                borderRadius: "6px",
                padding: "8px 14px",
                fontSize: "15px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <span
                  style={{
                    width: "136px",
                    color: catColor.text,
                    fontSize: "13px",
                    fontWeight: 700,
                  }}
                >
                  {CATEGORY_LABELS[row.category]}
                </span>
                <span style={{ fontWeight: 700, color: "#eef2f9" }}>
                  {truncateText(
                    row.qty && row.qty > 1 ? `${row.name} (x${row.qty})` : row.name,
                    48,
                  )}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                <span style={{ color: "#94a3b8", fontSize: "13px" }}>{row.storeName}</span>
                <span
                  style={{ fontWeight: 700, color: "#ffffff", width: "116px", textAlign: "right" }}
                >
                  {row.priceInr !== null ? formatINR(row.priceInr) : "—"}
                </span>
              </div>
            </div>
          );
        })}
        {extraCount > 0 ? (
          <div style={{ display: "flex", fontSize: "13px", color: "#94a3b8", paddingLeft: "6px" }}>
            + {extraCount} more component{extraCount === 1 ? "" : "s"}
          </div>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderTop: "1px solid #253046",
          paddingTop: "14px",
          fontSize: "14px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <span
            style={{
              backgroundColor: statusPalette.bg,
              border: `1px solid ${statusPalette.border}`,
              color: statusPalette.accent,
              fontWeight: 700,
              padding: "4px 10px",
              borderRadius: "6px",
            }}
          >
            {shared.compatSummary}
          </span>
          <span style={{ color: "#7dd3fc", fontWeight: 700 }}>
            {shared.evaluation.power.dcPeakW} W
            {shared.evaluation.power.psuWattageW
              ? ` / ${shared.evaluation.power.psuWattageW} W PSU`
              : " Peak"}
          </span>
        </div>
        <span style={{ color: "#8b9bb4", fontSize: "13px" }}>Indian PC Builder · rigcraft.in</span>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      headers,
      fonts: [
        { name: "Inter", data: fonts.regular, weight: 400, style: "normal" },
        { name: "Inter", data: fonts.bold, weight: 700, style: "normal" },
      ],
    },
  );
}

/**
 * Full single-page colorful Build Sheet PNG for sharing/downloading:
 * Renders ALL selected components with category colors, Indian retailer breakdown,
 * Peak Wattage & UPS sizing, AND full color-coded Compatibility Notes.
 */
export function renderBuildSheetResponse(
  shared: HydratedSharedBuild,
  opts?: { filename?: string },
): ImageResponse {
  const fonts = loadCardFonts();
  const title = shared.build.name?.trim() || "Custom Indian PC Build";
  const statusPalette = getStatusPalette(shared.evaluation.status);
  const issues = shared.evaluation.issues.slice(0, 10);
  const extraIssues = Math.max(0, shared.evaluation.issues.length - issues.length);

  const dateStr = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date());

  const modeLabel =
    shared.optMode === "single_store"
      ? "Single Store"
      : shared.optMode === "best_two"
        ? "Best 2 Stores"
        : "Split Cart";

  // Dynamic height so every single component + every compatibility note fits cleanly on one page
  const headerHeight = 140;
  const metricsHeight = 96;
  const tableHeaderHeight = 46;
  const rowsHeight = Math.max(1, shared.rows.length) * 60 + 24;
  const totalBarHeight = 62;
  const compatHeight =
    issues.length === 0 ? 96 : 66 + issues.length * 64 + (extraIssues > 0 ? 28 : 0);
  const footerHeight = 62;
  const outerPadding = 88;
  const totalHeight = Math.max(
    720,
    Math.min(
      2400,
      outerPadding +
        headerHeight +
        metricsHeight +
        tableHeaderHeight +
        rowsHeight +
        totalBarHeight +
        compatHeight +
        footerHeight,
    ),
  );

  const safeFilename = (opts?.filename ?? `rigcraft-${shared.slug}-sheet.png`).replace(
    /[^a-zA-Z0-9._-]/g,
    "-",
  );

  return new ImageResponse(
    <div
      style={{
        width: "1200px",
        height: `${totalHeight}px`,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#0b0e14",
        color: "#eef2f9",
        fontFamily: "Inter",
        padding: "40px 46px",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Top Brand + Title + Grand Total Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            backgroundColor: "#15171c",
            border: "1px solid #2a2e38",
            borderTop: "4px solid #f59e0b",
            borderRadius: "12px",
            padding: "22px 26px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div
                style={{
                  width: "16px",
                  height: "16px",
                  borderRadius: "4px",
                  backgroundColor: "#f59e0b",
                }}
              />
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 700,
                  color: "#f59e0b",
                  letterSpacing: "0.08em",
                }}
              >
                {APP_NAME.toUpperCase()} · BUILD SHEET
              </span>
              <span style={{ fontSize: "13px", color: "#8b9bb4" }}>· {dateStr} IST</span>
            </div>
            <span style={{ fontSize: "30px", fontWeight: 700, color: "#ffffff" }}>
              {truncateText(title, 44)}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              backgroundColor: "#291a06",
              border: "1px solid #f59e0b",
              borderRadius: "10px",
              padding: "12px 22px",
              gap: "2px",
            }}
          >
            <span style={{ fontSize: "11px", color: "#fcd34d", letterSpacing: "0.08em" }}>
              ESTIMATED TOTAL (INR)
            </span>
            <span style={{ fontSize: "34px", fontWeight: 700, color: "#ffffff" }}>
              {formatINR(shared.optimization.totalInr)}
            </span>
          </div>
        </div>

        {/* 4 Color-Coded Metric Pills */}
        <div style={{ display: "flex", gap: "14px" }}>
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              backgroundColor: statusPalette.bg,
              border: `1px solid ${statusPalette.border}`,
              borderLeft: `4px solid ${statusPalette.accent}`,
              borderRadius: "8px",
              padding: "12px 16px",
            }}
          >
            <span style={{ fontSize: "11px", color: statusPalette.text, letterSpacing: "0.06em" }}>
              COMPATIBILITY
            </span>
            <span style={{ fontSize: "17px", fontWeight: 700, color: statusPalette.accent }}>
              {shared.compatSummary}
            </span>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              backgroundColor: "#0c2438",
              border: "1px solid #075985",
              borderLeft: "4px solid #38bdf8",
              borderRadius: "8px",
              padding: "12px 16px",
            }}
          >
            <span style={{ fontSize: "11px", color: "#bae6fd", letterSpacing: "0.06em" }}>
              ESTIMATED PEAK POWER
            </span>
            <span style={{ fontSize: "17px", fontWeight: 700, color: "#7dd3fc" }}>
              {shared.evaluation.power.dcPeakW} W
              {shared.evaluation.power.psuWattageW
                ? ` / ${shared.evaluation.power.psuWattageW} W PSU`
                : ` (Rec ${shared.evaluation.power.recommendedPsuW}W)`}
            </span>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              backgroundColor: "#21153b",
              border: "1px solid #5b21b6",
              borderLeft: "4px solid #c084fc",
              borderRadius: "8px",
              padding: "12px 16px",
            }}
          >
            <span style={{ fontSize: "11px", color: "#e9d5ff", letterSpacing: "0.06em" }}>
              INDIAN UPS SIZING
            </span>
            <span style={{ fontSize: "16px", fontWeight: 700, color: "#d8b4fe" }}>
              {truncateText(shared.upsSummary, 28)}
            </span>
          </div>

          <div
            style={{
              width: "210px",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              backgroundColor: "#072b2a",
              border: "1px solid #115e59",
              borderLeft: "4px solid #2dd4bf",
              borderRadius: "8px",
              padding: "12px 16px",
            }}
          >
            <span style={{ fontSize: "11px", color: "#ccfbf1", letterSpacing: "0.06em" }}>
              RETAILERS
            </span>
            <span style={{ fontSize: "16px", fontWeight: 700, color: "#5eead4" }}>
              {shared.optimization.storesUsed.length}{" "}
              {shared.optimization.storesUsed.length === 1 ? "Store" : "Stores"} · {modeLabel}
            </span>
          </div>
        </div>

        {/* Full Component Table */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            backgroundColor: "#121722",
            border: "1px solid #253046",
            borderRadius: "10px",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "#182030",
              borderBottom: "1px solid #253046",
              padding: "12px 18px",
              fontSize: "12px",
              fontWeight: 700,
              color: "#94a3b8",
              letterSpacing: "0.06em",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
              <span style={{ width: "136px" }}>COMPONENT</span>
              <span>SELECTION &amp; SPECS</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
              <span style={{ width: "165px" }}>STORE</span>
              <span style={{ width: "120px", textAlign: "right" }}>PRICE</span>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            {shared.rows.map((row, idx) => {
              const catColor = CATEGORY_COLORS[row.category];
              return (
                <div
                  key={`${row.category}-${row.partId}-${idx}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    borderBottom: idx === shared.rows.length - 1 ? "none" : "1px solid #1e293b",
                    borderLeft: `4px solid ${catColor.accent}`,
                    backgroundColor: idx % 2 === 0 ? "#121722" : "#141a26",
                    padding: "10px 18px 10px 14px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                    <span
                      style={{
                        width: "136px",
                        display: "flex",
                        alignItems: "center",
                      }}
                    >
                      <span
                        style={{
                          backgroundColor: catColor.bg,
                          color: catColor.text,
                          fontSize: "12px",
                          fontWeight: 700,
                          padding: "3px 9px",
                          borderRadius: "5px",
                        }}
                      >
                        {CATEGORY_LABELS[row.category]}
                      </span>
                    </span>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                      <span style={{ fontSize: "15px", fontWeight: 700, color: "#eef2f9" }}>
                        {truncateText(
                          row.qty && row.qty > 1 ? `${row.name} (x${row.qty})` : row.name,
                          56,
                        )}
                      </span>
                      <span style={{ fontSize: "12px", color: "#8b9bb4" }}>
                        {truncateText(row.keySpec, 64)}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
                    <span
                      style={{
                        width: "165px",
                        fontSize: "13px",
                        color: row.priceInr !== null ? "#cbd5e1" : "#fbbf24",
                      }}
                    >
                      {truncateText(row.storeName, 20)}
                    </span>
                    <span
                      style={{
                        width: "120px",
                        textAlign: "right",
                        fontSize: "16px",
                        fontWeight: 700,
                        color: row.priceInr !== null ? "#ffffff" : "#94a3b8",
                      }}
                    >
                      {row.priceInr !== null ? formatINR(row.priceInr) : "Unavailable"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Subtotal Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "#182030",
              borderTop: "2px solid #33415c",
              padding: "14px 18px",
            }}
          >
            <span style={{ fontSize: "14px", fontWeight: 700, color: "#cbd5e1" }}>
              TOTAL ({shared.rows.length} {shared.rows.length === 1 ? "ITEM" : "ITEMS"}) · LIVE
              INDIAN RETAILER PRICING
            </span>
            <span style={{ fontSize: "22px", fontWeight: 700, color: "#38bdf8" }}>
              {formatINR(shared.optimization.totalInr)}
            </span>
          </div>
        </div>

        {/* Compatibility Notes Section */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            backgroundColor: "#121722",
            border: `1px solid ${statusPalette.border}`,
            borderRadius: "10px",
            padding: "16px 20px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span
              style={{
                fontSize: "13px",
                fontWeight: 700,
                color: "#eef2f9",
                letterSpacing: "0.06em",
              }}
            >
              COMPATIBILITY NOTES &amp; CHECKS
            </span>
            <span style={{ fontSize: "13px", fontWeight: 700, color: statusPalette.accent }}>
              {shared.compatSummary}
            </span>
          </div>

          {issues.length === 0 ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                backgroundColor: "#052e1c",
                border: "1px solid #065f46",
                borderRadius: "7px",
                padding: "10px 14px",
                fontSize: "14px",
                color: "#a7f3d0",
              }}
            >
              <span style={{ fontWeight: 700, color: "#34d399" }}>PASS</span>
              <span>
                All physical clearance, socket, RAM, power, and radiator checks passed with zero
                conflicts.
              </span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {issues.map((issue, i) => {
                const sev = SEVERITY_COLORS[issue.severity];
                return (
                  <div
                    key={`${issue.ruleId}-${i}`}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "12px",
                      backgroundColor: sev.bg,
                      borderLeft: `4px solid ${sev.accent}`,
                      borderRadius: "6px",
                      padding: "9px 12px",
                    }}
                  >
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 700,
                        color: sev.accent,
                        width: "110px",
                        paddingTop: "2px",
                      }}
                    >
                      {issue.ruleId} · {sev.label}
                    </span>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px", flex: 1 }}>
                      <span style={{ fontSize: "13px", fontWeight: 700, color: "#eef2f9" }}>
                        {truncateText(issue.title, 78)}
                      </span>
                      <span style={{ fontSize: "12px", color: "#cbd5e1" }}>
                        {truncateText(issue.detail, 128)}
                      </span>
                    </div>
                  </div>
                );
              })}
              {extraIssues > 0 ? (
                <span style={{ fontSize: "12px", color: "#94a3b8" }}>
                  + {extraIssues} additional note{extraIssues === 1 ? "" : "s"} in interactive
                  builder
                </span>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderTop: "1px solid #253046",
          paddingTop: "14px",
          marginTop: "16px",
          fontSize: "13px",
          color: "#8b9bb4",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
          <span>Generated by</span>
          <span style={{ color: "#f59e0b", fontWeight: 700 }}>{APP_NAME}</span>
          <span>· Spec-backed Indian PC Part Picker</span>
        </div>
        <span>Shipping not included · Live prices across 15 Indian stores</span>
      </div>
    </div>,
    {
      width: 1200,
      height: totalHeight,
      headers: {
        "Content-Disposition": `attachment; filename="${safeFilename}"`,
        "Cache-Control": "no-store",
      },
      fonts: [
        { name: "Inter", data: fonts.regular, weight: 400, style: "normal" },
        { name: "Inter", data: fonts.bold, weight: 700, style: "normal" },
      ],
    },
  );
}
