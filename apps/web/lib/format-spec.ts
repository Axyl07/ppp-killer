import type { Constraint } from "@rig/engine";
import type { CatalogPart } from "@rig/schema";

export function formatKeySpec(part: CatalogPart): string {
  switch (part.category) {
    case "cpu": {
      const bits = [
        part.specs.socket,
        part.specs.cores ? `${part.specs.cores}C/${part.specs.threads ?? part.specs.cores}T` : null,
        part.specs.peak_w ? `${part.specs.peak_w}W` : null,
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
    case "cpu_cooler": {
      if (part.specs.type === "aio") {
        return `${part.specs.radiator_mm ?? "?"}mm AIO`;
      }
      return `Air · ${part.specs.height_mm ?? "?"}mm`;
    }
    case "motherboard": {
      const bits = [
        part.specs.socket,
        part.specs.form_factor,
        part.specs.memory_type,
        part.specs.wifi ? "Wi-Fi" : null,
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
    case "memory": {
      const totalGb =
        part.specs.modules && part.specs.module_gb
          ? `${part.specs.modules * part.specs.module_gb}GB (${part.specs.modules}x${part.specs.module_gb})`
          : null;
      const bits = [
        totalGb,
        part.specs.type && part.specs.speed_mt_s
          ? `${part.specs.type}-${part.specs.speed_mt_s}`
          : part.specs.type,
        part.specs.cas_latency ? `CL${part.specs.cas_latency}` : null,
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
    case "storage": {
      const cap =
        part.specs.capacity_gb && part.specs.capacity_gb >= 1000
          ? `${part.specs.capacity_gb / 1000}TB`
          : part.specs.capacity_gb
            ? `${part.specs.capacity_gb}GB`
            : null;
      const bits = [
        cap,
        part.specs.interface?.toUpperCase(),
        part.specs.pcie_gen ? `Gen${part.specs.pcie_gen}` : part.specs.form_factor,
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
    case "gpu": {
      const bits = [
        part.specs.vram_gb ? `${part.specs.vram_gb}GB` : null,
        part.specs.length_mm ? `${part.specs.length_mm}mm` : null,
        part.specs.tbp_w ? `${part.specs.tbp_w}W` : null,
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
    case "case": {
      const bits = [
        part.specs.mobo_form_factors?.[0] ?? null,
        part.specs.max_gpu_length_mm ? `GPU ${part.specs.max_gpu_length_mm}mm` : "GPU ?",
        part.specs.max_psu_length_mm ? `PSU ${part.specs.max_psu_length_mm}mm` : "PSU ?",
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
    case "psu": {
      const bits = [
        part.specs.wattage_w ? `${part.specs.wattage_w}W` : null,
        part.specs.length_mm ? `${part.specs.length_mm}mm` : "Length ?",
        part.specs.atx_version ? `ATX ${part.specs.atx_version}` : null,
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
    case "ups": {
      const bits = [
        part.specs.va ? `${part.specs.va}VA` : null,
        part.specs.watts ? `${part.specs.watts}W` : null,
        part.specs.waveform === "pure_sine" ? "Pure Sine" : "Stepped Sine",
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
    case "monitor": {
      const bits = [
        part.specs.size_in ? `${part.specs.size_in}"` : null,
        part.specs.resolution?.toUpperCase(),
        part.specs.refresh_hz ? `${part.specs.refresh_hz}Hz` : null,
        part.specs.panel?.toUpperCase(),
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
  }
}

function getNestedField(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const key of parts) {
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export function partMatchesConstraint(part: CatalogPart, constraint: Constraint): boolean {
  const rawVal = getNestedField(part.specs as Record<string, unknown>, constraint.field);
  if (rawVal === null || rawVal === undefined) return false;

  if (constraint.field === "m2_slots" && Array.isArray(rawVal) && constraint.op === "gte") {
    return typeof constraint.value === "number" && rawVal.length >= constraint.value;
  }

  if (
    constraint.field === "radiator_support" &&
    typeof rawVal === "object" &&
    constraint.op === "includes"
  ) {
    const rad = rawVal as { front: number[]; top: number[]; side: number[]; rear: number[] };
    const needle = Number(constraint.value);
    return (
      rad.front.includes(needle) ||
      rad.top.includes(needle) ||
      rad.side.includes(needle) ||
      rad.rear.includes(needle)
    );
  }

  switch (constraint.op) {
    case "eq":
      return rawVal === constraint.value;
    case "lte":
      return (
        typeof rawVal === "number" &&
        typeof constraint.value === "number" &&
        rawVal <= constraint.value
      );
    case "gte":
      return (
        typeof rawVal === "number" &&
        typeof constraint.value === "number" &&
        rawVal >= constraint.value
      );
    case "in":
      return Array.isArray(constraint.value) && constraint.value.includes(rawVal);
    case "includes":
      return Array.isArray(rawVal) && rawVal.includes(constraint.value);
  }
}

export function computeFirstWordLatencyNs(part: CatalogPart): number | null {
  if (part.category !== "memory") return null;
  const speed = part.specs.speed_mt_s;
  const cl = part.specs.cas_latency;
  if (!speed || !cl || speed <= 0) return null;
  return Math.round(((cl * 2000) / speed) * 100) / 100;
}

export function formatFirstWordLatency(part: CatalogPart): string {
  const ns = computeFirstWordLatencyNs(part);
  if (ns === null) return "—";
  return `${Number.isInteger(ns) ? ns : ns.toFixed(2).replace(/0$/, "")} ns`;
}

export function formatPricePerGb(part: CatalogPart, priceInr: number | undefined): string | null {
  if (!priceInr || priceInr <= 0) return null;
  if (part.category === "memory" && part.specs.modules && part.specs.module_gb) {
    const gb = part.specs.modules * part.specs.module_gb;
    if (gb > 0) return `₹${Math.round(priceInr / gb)}/GB`;
  }
  if (part.category === "storage" && part.specs.capacity_gb && part.specs.capacity_gb > 0) {
    const perGb = priceInr / part.specs.capacity_gb;
    return `₹${perGb >= 10 ? Math.round(perGb) : perGb.toFixed(1)}/GB`;
  }
  return null;
}

export interface PartRatingSummary {
  stars: number; // integer 1..5
  score: number; // e.g. 4.6
  inStockStores: number;
  label: string;
}

/**
 * Deterministic, spec-and-availability rating (1–5 stars) grounded in verifiable
 * catalog data: spec verification confidence, multi-retailer Indian stock depth,
 * and modern release recency (zero synthetic user reviews).
 */
export function computePartRating(
  part: CatalogPart & { offers: readonly { stock: string }[] },
): PartRatingSummary {
  let pts = 2.6;
  if (part.specConfidence === "verified") pts += 1.2;
  else if (part.specConfidence === "sourced") pts += 0.9;
  else if (part.specConfidence === "community") pts += 0.4;

  const inStockStores = part.offers.filter((o) => o.stock === "in_stock").length;
  if (inStockStores >= 4) pts += 1.0;
  else if (inStockStores === 3) pts += 0.8;
  else if (inStockStores === 2) pts += 0.55;
  else if (inStockStores === 1) pts += 0.25;
  else pts -= 0.6;

  if (part.releaseYear && part.releaseYear >= 2024) pts += 0.2;
  else if (part.releaseYear && part.releaseYear >= 2022) pts += 0.1;

  const clamped = Math.max(1, Math.min(5, Math.round(pts * 10) / 10));
  const stars = Math.max(1, Math.min(5, Math.round(clamped)));
  const label = `${clamped.toFixed(1)}/5 (${inStockStores} ${inStockStores === 1 ? "store" : "stores"} in stock · ${part.specConfidence} specs)`;
  return { stars, score: clamped, inStockStores, label };
}

export function formatConstraintChip(c: Constraint): string {
  const opMap: Record<Constraint["op"], string> = {
    eq: "=",
    lte: "<=",
    gte: ">=",
    in: "in",
    includes: "supports",
  };
  const valStr = Array.isArray(c.value) ? c.value.join("/") : String(c.value);
  return `${c.field} ${opMap[c.op]} ${valStr}`;
}
