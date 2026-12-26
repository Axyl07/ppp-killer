import { CATEGORY_LABELS, PART_CATEGORIES, type PartCategory } from "@rig/schema";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PartDetailClient } from "@/components/part/part-detail-client";
import { ProductThumb } from "@/components/ui/media-badges";
import { extractCoolerFanMmFromTitle } from "@/lib/enrich-specs";
import { getPartDetail } from "@/lib/part-history-server";

export const dynamic = "force-dynamic";

const CONFIDENCE_META = {
  verified: {
    label: "Verified specs",
    cls: "bg-[var(--status-ok-bg)] text-[var(--status-ok)]",
  },
  sourced: {
    label: "Manufacturer sourced",
    cls: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
  },
  community: {
    label: "Community reported",
    cls: "bg-[var(--status-warn-bg)] text-[var(--status-warn)]",
  },
  unverified: {
    label: "Unverified specs",
    cls: "bg-[var(--surface-elevated)] text-[var(--muted)]",
  },
} as const;

const ACRONYMS: Record<string, string> = {
  vram: "VRAM",
  tbp: "TBP",
  tdp: "TDP",
  nvenc: "NVENC",
  cuda: "CUDA",
  pcie: "PCIe",
  m2: "M.2",
  sata: "SATA",
  eps: "EPS",
  atx: "ATX",
  psu: "PSU",
  gpu: "GPU",
  cpu: "CPU",
  ram: "RAM",
  igpu: "iGPU",
  wifi: "Wi-Fi",
  bt: "Bluetooth",
  va: "VA",
  avr: "AVR",
  tbw: "TBW",
  dram: "DRAM",
  pfc: "PFC",
  dimm: "DIMM",
  cas: "CAS",
  bios: "BIOS",
  mobo: "Motherboard",
  max: "Max",
  min: "Min",
  gb: "(GB)",
  mm: "(mm)",
  w: "(W)",
  hz: "(Hz)",
  in: "(in)",
  ghz: "(GHz)",
  mt: "MT",
  s: "s",
  "8pin": "8-pin",
};

function formatSpecValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return "— (Unknown)";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    if (key === "vendor") {
      if (value === "nvidia") return "NVIDIA";
      if (value === "amd") return "AMD";
      if (value === "intel") return "Intel";
    }
    if (value === "pure_sine") return "Pure Sine Wave";
    if (value === "stepped_sine") return "Stepped Sine Wave";
    if (value === "line_interactive") return "Line-Interactive";
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "None";
    if (key === "power_connectors") {
      return (value as Array<{ type: string; count: number }>)
        .map((c) => `${c.count}× ${c.type}`)
        .join(", ");
    }
    if (key === "m2_slots") {
      return (value as Array<{ lengths: number[]; pcie_gen: number }>)
        .map((s) => `PCIe Gen${s.pcie_gen} (${s.lengths.join("/")})`)
        .join(" · ");
    }
    if (key === "cpu_support") {
      return (value as Array<{ family: string; out_of_box: boolean; min_bios?: string }>)
        .map((s) =>
          s.out_of_box
            ? `${s.family} (Out of box)`
            : `${s.family} (BIOS ${s.min_bios ?? "update"})`,
        )
        .join(" · ");
    }
    return value.map((item) => formatSpecValue("", item)).join(", ");
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (key === "outputs") {
      const parts: string[] = [];
      if (typeof obj.hdmi === "number" && obj.hdmi > 0) parts.push(`${obj.hdmi}× HDMI`);
      if (typeof obj.dp === "number" && obj.dp > 0) parts.push(`${obj.dp}× DP`);
      return parts.length > 0 ? parts.join(", ") : "None";
    }
    if (key === "radiator_support") {
      const entries = (["front", "top", "side", "rear"] as const)
        .map((pos) => {
          const sizes = Array.isArray(obj[pos]) ? (obj[pos] as number[]) : [];
          return sizes.length > 0
            ? `${pos[0]?.toUpperCase()}${pos.slice(1)}: ${sizes.join("/")} mm`
            : null;
        })
        .filter(Boolean);
      return entries.length > 0 ? entries.join(" · ") : "None";
    }
    if (key === "connectors") {
      const labels: Record<string, string> = {
        eps_8pin: "EPS 8-pin",
        pcie_8pin: "PCIe 8-pin",
        v12_2x6: "12V-2x6",
        sata: "SATA",
      };
      return Object.entries(obj)
        .filter(([, v]) => typeof v === "number" && v > 0)
        .map(([k, v]) => `${v}× ${labels[k] ?? k}`)
        .join(", ");
    }
    if (key === "battery") {
      return `${obj.count ?? 1}× ${obj.voltage_v ?? "?"}V ${obj.ah ?? "?"}Ah`;
    }
    if (key === "outlets") {
      const out: string[] = [];
      if (typeof obj.indian_5a === "number" && obj.indian_5a > 0) {
        out.push(`${obj.indian_5a}× Indian 5A`);
      }
      if (typeof obj.iec === "number" && obj.iec > 0) out.push(`${obj.iec}× IEC`);
      return out.join(", ") || "None";
    }
    return Object.entries(obj)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => `${k.toUpperCase()}: ${String(v)}`)
      .join(" · ");
  }
  return String(value);
}

function humanizeKey(key: string): string {
  if (key === "max_memory_mt_s" || key === "speed_mt_s") {
    return key === "max_memory_mt_s" ? "Max Memory Speed (MT/s)" : "Speed (MT/s)";
  }
  return key
    .split("_")
    .map((word) => {
      const lower = word.toLowerCase();
      if (ACRONYMS[lower]) return ACRONYMS[lower];
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

export default async function PartDetailPage({
  params,
}: {
  params: Promise<{ category: string; partId: string }>;
}) {
  const { category, partId } = await params;
  if (!PART_CATEGORIES.includes(category as PartCategory)) {
    notFound();
  }

  const detail = await getPartDetail(partId, "90d");
  if (!detail || detail.part.category !== category) {
    notFound();
  }

  const conf = CONFIDENCE_META[detail.part.specConfidence];
  const specEntries: Array<[string, unknown]> = Object.entries(
    detail.part.specs as Record<string, unknown>,
  );
  if (detail.part.category === "cpu_cooler") {
    const fanMm = extractCoolerFanMmFromTitle(detail.part.name);
    if (fanMm) {
      specEntries.push(["fan_size_mm", `${fanMm} mm (from title)`]);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2 border-b border-[var(--border)] pb-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <Link
            href={`/parts/${category}`}
            className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{CATEGORY_LABELS[detail.part.category]} Catalog</span>
          </Link>
          <span className="text-[var(--muted)]">/</span>
          <Link href="/about/methodology" className="text-[var(--muted)] hover:text-[var(--text)]">
            Verification methodology
          </Link>
        </div>

        <div className="flex items-center gap-3.5">
          <ProductThumb
            partId={detail.part.id}
            name={detail.part.name}
            category={detail.part.category}
            imageUrl={detail.part.imageUrl}
            size="lg"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
                {detail.part.name}
              </h1>
              <span
                data-testid="spec-confidence-badge"
                className={`rounded px-2 py-0.5 font-mono-spec text-xs ${conf.cls}`}
              >
                {conf.label}
              </span>
            </div>

            <p className="font-mono-spec text-xs text-[var(--muted)]">
              Brand: {detail.part.brand}
              {detail.part.series ? ` · Series: ${detail.part.series}` : ""}
              {detail.part.mpns.length > 0 ? ` · MPN: ${detail.part.mpns.join(", ")}` : ""}
            </p>
          </div>
        </div>
      </div>

      <PartDetailClient
        data={{
          ...detail,
          history: { ...detail.history, perRetailer: [] },
        }}
      />

      <section
        data-layout-check
        aria-label="Technical specifications"
        className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
          <h2 className="text-sm font-semibold text-[var(--text)]">Specifications</h2>
          <span className="font-mono-spec text-xs text-[var(--muted)]">
            Spec version v{detail.part.specVersion}
          </span>
        </div>
        <div className="divide-y divide-[var(--border)]">
          {specEntries.map(([key, val]) => (
            <div
              key={key}
              className="grid grid-cols-1 gap-1 px-4 py-2.5 text-xs sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-3"
            >
              <span className="font-medium text-[var(--muted)]">{humanizeKey(key)}</span>
              <span className="break-words font-mono-spec text-[var(--text)]">
                {formatSpecValue(key, val)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section
        data-layout-check
        aria-label="Specification provenance"
        className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-xs"
      >
        <h2 className="text-sm font-semibold text-[var(--text)]">Provenance &amp; Sources</h2>
        {detail.part.specSources.length === 0 ? (
          <p className="text-[var(--muted)]">
            No manufacturer datasheet URLs recorded yet. Primary compatibility checks treat missing
            clearances as unverified rather than silently passing.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {detail.part.specSources.map((src, idx) => (
              <li key={`${src.url}-${idx}`} className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono-spec text-[10px] uppercase text-[var(--muted)]">
                  {src.kind}
                </span>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 break-all text-[var(--accent)] hover:underline"
                >
                  <span>{src.url}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>
                <span className="font-mono-spec text-[var(--muted)]">
                  (retrieved {src.retrievedAt})
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
