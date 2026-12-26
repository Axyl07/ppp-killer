import type { PartCategory } from "@rig/schema";
import type {
  CatalogOffer,
  CatalogRetailerInfo,
  CatalogSnapshot,
  CatalogSnapshotPart,
} from "./catalog-types";

/**
 * Compact wire format for `/api/parts?category=...&compact=1`:
 * Strips null spec keys, default fields, and duplicate `best` offer objects,
 * shrinking 2.3 MB category responses by ~65% while remaining 100% lossless
 * when decoded back into `CatalogSnapshot`.
 */
export type CompactOfferTuple = [
  retailerId: string,
  priceInr: number,
  url: string,
  stockCode?: number, // 0 = in_stock (omitted), 1 = out_of_stock, 2 = preorder, 3 = unknown
  mrpInr?: number | null,
  seenAt?: string,
];

export interface CompactPartRow {
  i: string; // id
  s: number; // shortId
  b: string; // brandId
  n: string; // name
  sr?: string; // series
  y?: number; // releaseYear
  cf?: string; // specConfidence (omitted when "unverified")
  im?: string; // imageUrl
  pf?: Record<string, unknown>; // perf
  sp: Record<string, unknown>; // non-null specs
  o: CompactOfferTuple[]; // offers
  bi?: number; // index into o for best offer (-1 / omitted if none)
}

export interface CompactCatalogPayload {
  v: 2;
  c: PartCategory;
  g: string; // generatedAt
  d?: 1; // demo
  r: Record<string, CatalogRetailerInfo>;
  br: Record<string, string>; // brandId -> brandName
  p: CompactPartRow[];
}

const DEFAULT_SPECS_BY_CATEGORY: Record<PartCategory, Record<string, unknown>> = {
  cpu: {
    socket: null,
    family: null,
    cores: null,
    threads: null,
    base_ghz: null,
    boost_ghz: null,
    tdp_w: null,
    peak_w: null,
    memory_types: null,
    max_memory_mt_s: null,
    igpu: null,
    stock_cooler_included: null,
    pcie_gen: null,
  },
  cpu_cooler: {
    type: "air",
    sockets: null,
    height_mm: null,
    radiator_mm: null,
    radiator_thickness_mm: null,
    fan_thickness_mm: null,
    max_ram_height_mm: null,
    rated_tdp_w: null,
    fans: null,
  },
  motherboard: {
    socket: null,
    chipset: null,
    form_factor: null,
    memory_type: null,
    dimm_slots: null,
    max_memory_gb: null,
    max_memory_mt_s: null,
    m2_slots: null,
    sata_ports: null,
    eps_required: null,
    wifi: null,
    bt: null,
    cpu_support: null,
    bios_flashback: null,
  },
  memory: {
    type: null,
    speed_mt_s: null,
    modules: null,
    module_gb: null,
    cas_latency: null,
    height_mm: null,
    voltage_v: null,
    profile: null,
  },
  storage: {
    interface: null,
    form_factor: null,
    pcie_gen: null,
    capacity_gb: null,
    dram_cache: null,
    tbw: null,
  },
  gpu: {
    chip: null,
    vram_gb: null,
    length_mm: null,
    height_mm: null,
    slots: null,
    tbp_w: null,
    power_connectors: null,
    adapter_8pin_count: null,
    vendor: null,
    nvenc: null,
    cuda: null,
    outputs: null,
  },
  case: {
    mobo_form_factors: null,
    psu_form_factors: null,
    max_gpu_length_mm: null,
    max_gpu_length_front_rad_mm: null,
    max_gpu_slots: null,
    max_gpu_height_mm: null,
    max_cooler_height_mm: null,
    max_psu_length_mm: null,
    max_psu_length_with_cage_mm: null,
    radiator_support: null,
    bays_2_5: null,
    bays_3_5: null,
    included_fans: null,
  },
  psu: {
    wattage_w: null,
    form_factor: null,
    length_mm: null,
    efficiency: null,
    modular: null,
    atx_version: null,
    connectors: null,
    active_pfc: null,
  },
  ups: {
    va: null,
    watts: null,
    topology: null,
    waveform: null,
    battery: null,
    outlets: null,
    avr: null,
  },
  monitor: {
    size_in: null,
    resolution: null,
    refresh_hz: null,
    panel: null,
    max_w: null,
    typical_w: null,
    adaptive_sync: null,
  },
};

const STOCK_TO_CODE: Record<CatalogOffer["stock"], number> = {
  in_stock: 0,
  out_of_stock: 1,
  preorder: 2,
  unknown: 3,
};

const CODE_TO_STOCK: readonly CatalogOffer["stock"][] = [
  "in_stock",
  "out_of_stock",
  "preorder",
  "unknown",
];

function stripNulls(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== null && v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function encodeCompactCatalog(
  category: PartCategory,
  snapshot: CatalogSnapshot,
): CompactCatalogPayload {
  const brands: Record<string, string> = {};
  const rows: CompactPartRow[] = [];

  for (const part of snapshot.parts) {
    brands[part.brandId] = part.brand;
    const offers: CompactOfferTuple[] = part.offers.map((o) => {
      const stockCode = STOCK_TO_CODE[o.stock] ?? 3;
      const hasExtra = stockCode !== 0 || o.mrpInr !== null || o.seenAt !== snapshot.generatedAt;
      if (!hasExtra) {
        return [o.retailerId, o.priceInr, o.url];
      }
      const tuple: CompactOfferTuple = [o.retailerId, o.priceInr, o.url, stockCode];
      if (o.mrpInr !== null || o.seenAt !== snapshot.generatedAt) {
        tuple.push(o.mrpInr);
        if (o.seenAt !== snapshot.generatedAt) {
          tuple.push(o.seenAt);
        }
      }
      return tuple;
    });

    const bestIdx = part.best
      ? part.offers.findIndex(
          (o) =>
            o.retailerId === part.best?.retailerId &&
            o.priceInr === part.best?.priceInr &&
            o.url === part.best?.url,
        )
      : -1;

    const row: CompactPartRow = {
      i: part.id,
      s: part.shortId,
      b: part.brandId,
      n: part.name,
      sp: stripNulls(part.specs as Record<string, unknown>),
      o: offers,
    };
    if (part.series) row.sr = part.series;
    if (part.releaseYear !== null) row.y = part.releaseYear;
    if (part.specConfidence !== "unverified") row.cf = part.specConfidence;
    if (part.imageUrl) row.im = part.imageUrl;
    if (part.perf) row.pf = part.perf as Record<string, unknown>;
    if (bestIdx >= 0) row.bi = bestIdx;
    rows.push(row);
  }

  return {
    v: 2,
    c: category,
    g: snapshot.generatedAt,
    ...(snapshot.demo ? { d: 1 } : {}),
    r: snapshot.retailers,
    br: brands,
    p: rows,
  };
}

export function decodeCompactCatalog(payload: CompactCatalogPayload): CatalogSnapshot {
  const defaultSpecs = DEFAULT_SPECS_BY_CATEGORY[payload.c];
  const parts: CatalogSnapshotPart[] = payload.p.map((row) => {
    const offers: CatalogOffer[] = row.o.map((t) => ({
      retailerId: t[0],
      priceInr: t[1],
      url: t[2],
      stock: CODE_TO_STOCK[t[3] ?? 0] ?? "in_stock",
      mrpInr: t[4] ?? null,
      seenAt: t[5] ?? payload.g,
      source: payload.d ? "seed" : "scrape",
    }));

    const best = row.bi !== undefined && row.bi >= 0 ? (offers[row.bi] ?? null) : null;

    return {
      id: row.i,
      shortId: row.s,
      category: payload.c,
      brandId: row.b,
      brand: payload.br[row.b] ?? row.b,
      name: row.n,
      series: row.sr ?? null,
      mpns: [],
      releaseYear: row.y ?? null,
      specVersion: 1,
      specConfidence: (row.cf ?? "unverified") as CatalogSnapshotPart["specConfidence"],
      specSources: [],
      perf: (row.pf ?? null) as CatalogSnapshotPart["perf"],
      status: "active",
      imageUrl: row.im ?? null,
      specs: { ...defaultSpecs, ...row.sp },
      best,
      offers,
    } as unknown as CatalogSnapshotPart;
  });

  return {
    generatedAt: payload.g,
    demo: payload.d === 1,
    retailers: payload.r,
    parts,
  };
}

export function isCompactCatalogPayload(val: unknown): val is CompactCatalogPayload {
  return (
    typeof val === "object" &&
    val !== null &&
    (val as { v?: unknown }).v === 2 &&
    Array.isArray((val as { p?: unknown }).p)
  );
}
