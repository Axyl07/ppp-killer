import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_NAME, CATEGORY_LABELS, formatINR } from "@rig/schema";
import { ImageResponse } from "next/og";
import type { HydratedSharedBuild } from "./share-server";

let cachedFonts: { regular: ArrayBuffer; bold: ArrayBuffer } | null = null;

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

export function renderBuildCardResponse(
  shared: HydratedSharedBuild,
  opts?: { download?: boolean },
): ImageResponse {
  const fonts = loadCardFonts();
  const visibleRows = shared.rows.slice(0, 8);
  const extraCount = Math.max(0, shared.rows.length - visibleRows.length);
  const title = shared.build.name?.trim() || "Custom Indian PC Build";

  const statusColor =
    shared.evaluation.status === "errors"
      ? "#f87171"
      : shared.evaluation.status === "warnings"
        ? "#fbbf24"
        : "#34d399";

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
        backgroundColor: "#0b0d12",
        color: "#e6ebf5",
        fontFamily: "Inter",
        padding: "40px 48px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          borderBottom: "1px solid #242c3e",
          paddingBottom: "22px",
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
                fontSize: "16px",
                fontWeight: 700,
                color: "#38bdf8",
                letterSpacing: "0.06em",
              }}
            >
              {APP_NAME.toUpperCase()}
            </span>
            <span style={{ fontSize: "15px", color: "#94a0b8" }}>· /b/{shared.slug}</span>
          </div>
          <span style={{ fontSize: "32px", fontWeight: 700, color: "#e6ebf5" }}>
            {truncateText(title, 44)}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: "6px",
          }}
        >
          <span style={{ fontSize: "13px", color: "#94a0b8", letterSpacing: "0.08em" }}>
            ESTIMATED TOTAL (INR)
          </span>
          <span style={{ fontSize: "40px", fontWeight: 700, color: "#e6ebf5" }}>
            {formatINR(shared.optimization.totalInr)}
          </span>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "8px",
          marginTop: "18px",
          flexGrow: 1,
        }}
      >
        {visibleRows.map((row) => (
          <div
            key={`${row.category}-${row.partId}`}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "#121620",
              border: "1px solid #242c3e",
              borderRadius: "6px",
              padding: "9px 16px",
              fontSize: "16px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
              <span style={{ width: "145px", color: "#94a0b8", fontSize: "14px" }}>
                {CATEGORY_LABELS[row.category]}
              </span>
              <span style={{ fontWeight: 700, color: "#e6ebf5" }}>
                {truncateText(row.qty && row.qty > 1 ? `${row.name} (x${row.qty})` : row.name, 48)}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
              <span style={{ color: "#94a0b8", fontSize: "14px" }}>{row.storeName}</span>
              <span
                style={{ fontWeight: 700, color: "#e6ebf5", width: "120px", textAlign: "right" }}
              >
                {row.priceInr !== null ? formatINR(row.priceInr) : "—"}
              </span>
            </div>
          </div>
        ))}
        {extraCount > 0 ? (
          <div style={{ display: "flex", fontSize: "14px", color: "#94a0b8", paddingLeft: "6px" }}>
            + {extraCount} more component{extraCount === 1 ? "" : "s"}
          </div>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderTop: "1px solid #242c3e",
          paddingTop: "16px",
          fontSize: "15px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
          <span style={{ color: statusColor, fontWeight: 700 }}>{shared.compatSummary}</span>
          <span style={{ color: "#cfd7e6" }}>
            Peak Load: {shared.evaluation.power.dcPeakW} W
            {shared.evaluation.power.psuWattageW
              ? ` / ${shared.evaluation.power.psuWattageW} W PSU`
              : ""}
          </span>
        </div>
        <span style={{ color: "#94a0b8", fontSize: "14px" }}>
          Spec-backed Indian PC Builder · rigcraft.in
        </span>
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
