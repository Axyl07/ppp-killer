import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  type BuildExportInput,
  type BuildV1,
  BuildV1Schema,
  canonicalizeBuild,
  collectBuildPartIds,
  computeBuildSlug,
  exportBuildBBCode,
  exportBuildCsv,
  exportBuildHtmlTable,
  exportBuildPlainText,
  exportBuildRedditMarkdown,
  SHARE_SLUG_LENGTH,
} from "../src/index.ts";

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, "../../..");

function fontHasCodepoint(buf: Buffer, cp: number): boolean {
  const numTables = buf.readUInt16BE(4);
  let cmapOffset = 0;
  for (let i = 0; i < numTables; i += 1) {
    const off = 12 + i * 16;
    if (buf.subarray(off, off + 4).toString("ascii") === "cmap") {
      cmapOffset = buf.readUInt32BE(off + 8);
      break;
    }
  }
  if (cmapOffset === 0) return false;
  const subCount = buf.readUInt16BE(cmapOffset + 2);
  for (let i = 0; i < subCount; i += 1) {
    const rec = cmapOffset + 4 + i * 8;
    const subOff = cmapOffset + buf.readUInt32BE(rec + 4);
    const fmt = buf.readUInt16BE(subOff);
    if (fmt === 4) {
      const segCount = buf.readUInt16BE(subOff + 6) / 2;
      const endOff = subOff + 14;
      const startOff = endOff + segCount * 2 + 2;
      for (let s = 0; s < segCount; s += 1) {
        const end = buf.readUInt16BE(endOff + s * 2);
        const start = buf.readUInt16BE(startOff + s * 2);
        if (cp >= start && cp <= end) return true;
      }
    } else if (fmt === 12) {
      const nGroups = buf.readUInt32BE(subOff + 12);
      for (let g = 0; g < nGroups; g += 1) {
        const base = subOff + 16 + g * 12;
        const start = buf.readUInt32BE(base);
        const end = buf.readUInt32BE(base + 4);
        if (cp >= start && cp <= end) return true;
      }
    }
  }
  return false;
}

describe("@rig/schema share slug determinism & validation", () => {
  it("computes identical 10-char base62 slug regardless of JS key order or multi-slot order", () => {
    const a: BuildV1 = {
      v: 1,
      name: "  1440p Gaming Rig  ",
      items: {
        cpu: "cpu-amd-r5-7600",
        gpu: "gpu-msi-rtx-5070-ventus-2x-oc-12g",
        memory: [
          { id: "ram-b", qty: 1 },
          { id: "ram-a", qty: 2 },
        ],
        storage: [
          { id: "ssd-2", qty: 1 },
          { id: "ssd-1", qty: 1 },
        ],
        monitor: [],
      },
    };

    const b: BuildV1 = {
      items: {
        monitor: [],
        storage: [
          { id: "ssd-1", qty: 1 },
          { id: "ssd-2", qty: 1 },
        ],
        gpu: "gpu-msi-rtx-5070-ventus-2x-oc-12g",
        memory: [
          { id: "ram-a", qty: 2 },
          { id: "ram-b", qty: 1 },
        ],
        cpu: "cpu-amd-r5-7600",
      },
      name: "1440p Gaming Rig",
      v: 1,
    };

    expect(canonicalizeBuild(a)).toBe(canonicalizeBuild(b));
    const slugA = computeBuildSlug(a);
    const slugB = computeBuildSlug(b);
    expect(slugA).toBe(slugB);
    expect(slugA).toHaveLength(SHARE_SLUG_LENGTH);
    expect(slugA).toMatch(/^[0-9A-Za-z]{10}$/);

    const different: BuildV1 = { ...a, items: { ...a.items, psu: "psu-deepcool-pn750m" } };
    expect(computeBuildSlug(different)).not.toBe(slugA);
    expect(collectBuildPartIds(a)).toEqual([
      "cpu-amd-r5-7600",
      "gpu-msi-rtx-5070-ventus-2x-oc-12g",
      "ram-a",
      "ram-b",
      "ssd-1",
      "ssd-2",
    ]);
  });

  it("rejects BuildV1 payloads exceeding name length or slot limits", () => {
    expect(
      BuildV1Schema.safeParse({
        v: 1,
        name: "x".repeat(61),
        items: { memory: [], storage: [], monitor: [] },
      }).success,
    ).toBe(false);

    expect(
      BuildV1Schema.safeParse({
        v: 1,
        items: {
          memory: [
            { id: "a", qty: 1 },
            { id: "b", qty: 1 },
            { id: "c", qty: 1 },
          ],
          storage: [],
          monitor: [],
        },
      }).success,
    ).toBe(false);
  });
});

describe("@rig/schema Reddit Markdown & plain-text export goldens", () => {
  const sample: BuildExportInput = {
    title: "1440p Indian Gaming Rig",
    rows: [
      {
        category: "cpu",
        name: "AMD Ryzen 5 7600",
        storeName: "PrimeABGB",
        priceInr: 18299,
      },
      {
        category: "gpu",
        name: "MSI RTX 5070 Ventus 2X OC 12GB",
        storeName: "PrimeABGB",
        priceInr: 50799,
      },
      {
        category: "storage",
        name: "WD Blue SN580 1TB",
        qty: 2,
        storeName: "MDComputers",
        priceInr: 11398,
      },
    ],
    totalInr: 80496,
    dcPeakW: 405,
    psuWattageW: 750,
    compatSummary: "Compatible (0 errors)",
    shareUrl: "https://rigcraft.in/b/Ab12Cd34Ef",
  };

  it("matches exact Reddit Markdown golden output", () => {
    const md = exportBuildRedditMarkdown(sample);
    expect(md).toBe(
      [
        "**1440p Indian Gaming Rig**",
        "",
        "| Component | Selection | Store | Price |",
        "| :--- | :--- | :--- | ---: |",
        "| CPU | AMD Ryzen 5 7600 | PrimeABGB | ₹18,299 |",
        "| Graphics Card | MSI RTX 5070 Ventus 2X OC 12GB | PrimeABGB | ₹50,799 |",
        "| Storage | WD Blue SN580 1TB (x2) | MDComputers | ₹11,398 |",
        "| **Total** | | | **₹80,496** |",
        "",
        "- **Estimated Peak Load:** 405 W peak / 750 W PSU",
        "- **Compatibility:** Compatible (0 errors)",
        "- **RigCraft IN Link:** https://rigcraft.in/b/Ab12Cd34Ef",
      ].join("\n"),
    );
  });

  it("matches exact Discord/WhatsApp plain-text golden output", () => {
    const txt = exportBuildPlainText(sample);
    expect(txt).toBe(
      [
        "1440p Indian Gaming Rig — RigCraft IN",
        "",
        "CPU: AMD Ryzen 5 7600 — ₹18,299 (PrimeABGB)",
        "Graphics Card: MSI RTX 5070 Ventus 2X OC 12GB — ₹50,799 (PrimeABGB)",
        "Storage: WD Blue SN580 1TB (x2) — ₹11,398 (MDComputers)",
        "",
        "Total: ₹80,496 (shipping not included)",
        "Peak Load: 405 W / 750 W | Compatibility: Compatible (0 errors)",
        "Build Link: https://rigcraft.in/b/Ab12Cd34Ef",
      ].join("\n"),
    );
  });

  it("includes clickable store links, UPS sizing, and compatibility notes when supplied", () => {
    const firstRow = sample.rows[0];
    expect(firstRow).toBeDefined();
    if (!firstRow) return;
    const md = exportBuildRedditMarkdown({
      ...sample,
      rows: [
        {
          ...firstRow,
          url: "https://www.primeabgb.com/r5-7600",
        },
      ],
      upsSummary: "1500VA / 900W (450 W AC)",
      compatibilityNotes: ["[WARNING · P04] PSU headroom below 25%"],
    });
    expect(md).toContain("[PrimeABGB](https://www.primeabgb.com/r5-7600)");
    expect(md).toContain("- **UPS Sizing:** 1500VA / 900W (450 W AC)");
    expect(md).toContain("**Compatibility Notes:**");
    expect(md).toContain("- [WARNING · P04] PSU headroom below 25%");

    const txt = exportBuildPlainText({
      ...sample,
      upsSummary: "1500VA / 900W (450 W AC)",
      compatibilityNotes: ["[WARNING · P04] PSU headroom below 25%"],
    });
    expect(txt).toContain("UPS: 1500VA / 900W (450 W AC)");
    expect(txt).toContain("Compatibility Notes:");
    expect(txt).toContain("- [WARNING · P04] PSU headroom below 25%");
  });

  it("exports BBCode, HTML table, and CSV markup cleanly", () => {
    const bb = exportBuildBBCode({
      ...sample,
      compatibilityNotes: ["[NOTE · M04] Enable EXPO in BIOS"],
    });
    expect(bb).toContain("[table]");
    expect(bb).toContain("[b]1440p Indian Gaming Rig[/b]");
    expect(bb).toContain("[*] [NOTE · M04] Enable EXPO in BIOS");

    const html = exportBuildHtmlTable(sample);
    expect(html).toContain("<table>");
    expect(html).toContain("AMD Ryzen 5 7600");
    expect(html).toContain("₹80,496");

    const csv = exportBuildCsv(sample);
    expect(csv).toContain("Component,Selection,Qty,Store,Price (INR),Store URL");
    expect(csv).toContain("CPU,AMD Ryzen 5 7600,1,PrimeABGB,18299,");
    expect(csv).toContain("Total,,,,80496,https://rigcraft.in/b/Ab12Cd34Ef");
  });

  it("bundled Inter TTF fonts for Satori PNG cards include U+20B9 Indian Rupee glyph", () => {
    for (const file of ["Inter-Regular.ttf", "Inter-Bold.ttf"]) {
      const buf = readFileSync(resolve(REPO_ROOT, "apps/web/assets/fonts", file));
      expect(buf.length).toBeGreaterThan(50_000);
      expect(fontHasCodepoint(buf, 0x20b9), `${file} must contain U+20B9 (₹)`).toBe(true);
    }
  });
});
