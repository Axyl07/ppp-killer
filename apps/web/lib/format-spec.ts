import type { Constraint } from "@rig/engine";
import type { CatalogPart } from "@rig/schema";
import {
  extractCoolerFanMmFromTitle,
  extractCoolerHeightMmFromTitle,
  extractCoolerRadiatorMmFromTitle,
} from "./enrich-specs";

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
        const rad = part.specs.radiator_mm ?? extractCoolerRadiatorMmFromTitle(part.name);
        return rad ? `${rad}mm AIO` : "Liquid AIO";
      }
      const height = part.specs.height_mm ?? extractCoolerHeightMmFromTitle(part.name);
      if (height) return `Air · ${height}mm`;
      const fanMm = extractCoolerFanMmFromTitle(part.name);
      if (fanMm) return `Air · ${fanMm}mm Fan`;
      if (/\blow[\s-]?profile\b/i.test(part.name)) return "Air · Low Profile";
      if (/\bdual[\s-]?tower\b/i.test(part.name)) return "Air · Dual Tower";
      return "Air Tower";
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
      const isHdd =
        part.specs.form_factor === "3_5" ||
        /\b(hdd|hard\s*drive|hard\s*disk|7200\s*rpm|5400\s*rpm|barracuda|ironwolf|skyhawk)\b/i.test(
          part.name,
        );
      const rpm = part.name.match(/\b(5400|5900|7200)\s*rpm\b/i);
      const driveType = rpm?.[1] ? `${rpm[1]} RPM` : isHdd ? "HDD" : "SSD";
      const ifaceLabel = /\bmsata\b/i.test(part.name)
        ? "mSATA"
        : /\bm\.?2\s*sata\b/i.test(part.name) ||
            (part.specs.interface === "sata" && part.specs.form_factor?.startsWith("m2_"))
          ? "M.2 SATA"
          : part.specs.interface === "nvme"
            ? `M.2 PCIe ${part.specs.pcie_gen ?? 4}.0 X4`
            : part.specs.interface === "sata"
              ? "SATA 6.0 Gb/s"
              : null;
      const bits = [cap, driveType, ifaceLabel].filter(Boolean);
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
        part.specs.max_gpu_length_mm ? `GPU ${part.specs.max_gpu_length_mm}mm` : null,
        part.specs.max_psu_length_mm ? `PSU ${part.specs.max_psu_length_mm}mm` : null,
        !part.specs.max_gpu_length_mm && part.specs.included_fans
          ? `${part.specs.included_fans} Fans`
          : null,
      ].filter(Boolean);
      return bits.join(" · ") || "—";
    }
    case "psu": {
      const effLabel =
        part.specs.efficiency && part.specs.efficiency !== "none"
          ? `80+ ${part.specs.efficiency[0]?.toUpperCase()}${part.specs.efficiency.slice(1)}`
          : null;
      const modLabel =
        part.specs.modular === "full"
          ? "Full Modular"
          : part.specs.modular === "semi"
            ? "Semi-Modular"
            : null;
      const bits = [
        part.specs.wattage_w ? `${part.specs.wattage_w}W` : null,
        effLabel,
        part.specs.length_mm ? `${part.specs.length_mm}mm` : modLabel,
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

export function computePricePerGbInr(
  part: CatalogPart,
  priceInr: number | undefined,
): number | null {
  if (!priceInr || priceInr <= 0) return null;
  if (part.category === "memory" && part.specs.modules && part.specs.module_gb) {
    const gb = part.specs.modules * part.specs.module_gb;
    if (gb > 0) return priceInr / gb;
  }
  if (part.category === "storage" && part.specs.capacity_gb && part.specs.capacity_gb > 0) {
    return priceInr / part.specs.capacity_gb;
  }
  return null;
}

export function formatPricePerGb(part: CatalogPart, priceInr: number | undefined): string | null {
  const perGb = computePricePerGbInr(part, priceInr);
  if (perGb === null) return null;
  if (part.category === "memory") {
    return `₹${Math.round(perGb)}/GB`;
  }
  return `₹${perGb >= 10 ? Math.round(perGb) : perGb.toFixed(1)}/GB`;
}

export interface PartRatingSummary {
  stars: number; // integer 1..5
  score: number; // 1.0..5.0
  inStockStores: number;
  label: string;
}

const TIER1_BRANDS = new Set([
  "amd",
  "intel",
  "nvidia",
  "asus",
  "msi",
  "gigabyte",
  "gskill",
  "corsair",
  "crucial",
  "kingston",
  "samsung",
  "wd",
  "western-digital",
  "seagate",
  "seasonic",
  "super-flower",
  "noctua",
  "arctic",
  "deepcool",
  "lian-li",
  "fractal-design",
  "nzxt",
  "be-quiet",
  "cooler-master",
  "sapphire",
  "asrock",
  "lg",
  "dell",
  "benq",
  "apc",
  "teamgroup",
  "adata",
  "xpg",
  "lexar",
  "klevv",
  "sk-hynix",
]);

/**
 * Deterministic RigCraft Hardware & Market Score (1.0–5.0 stars) computed from
 * verifiable per-part specs, hardware tier/latency metrics, spec completeness,
 * and Indian multi-retailer stock depth.
 */
export function computePartRating(
  part: CatalogPart & {
    offers: readonly { stock: string; priceInr: number }[];
    imageUrl?: string | null;
  },
): PartRatingSummary {
  let pts = 2.75;
  const reasons: string[] = [];

  // 1. Multi-retailer stock depth
  const inStockStores = part.offers.filter((o) => o.stock === "in_stock").length;
  if (inStockStores >= 5) {
    pts += 0.75;
    reasons.push(`${inStockStores} stores`);
  } else if (inStockStores >= 3) {
    pts += 0.55;
    reasons.push(`${inStockStores} stores`);
  } else if (inStockStores === 2) {
    pts += 0.35;
    reasons.push("2 stores");
  } else if (inStockStores === 1) {
    pts += 0.05;
  } else {
    pts -= 0.75;
    reasons.push("out of stock");
  }

  // 2. Spec verification & datasheet completeness
  if (part.specConfidence === "verified") {
    pts += 0.45;
    reasons.push("verified specs");
  } else if (part.specConfidence === "sourced") {
    pts += 0.3;
    reasons.push("sourced specs");
  } else if (part.specConfidence === "community") {
    pts += 0.12;
  }

  const specVals = Object.values(part.specs as Record<string, unknown>);
  const filledRatio =
    specVals.length > 0
      ? specVals.filter((v) => v !== null && v !== undefined).length / specVals.length
      : 0;
  pts += filledRatio * 0.3;

  // 3. Brand reputation + listing completeness
  if (TIER1_BRANDS.has(part.brandId.toLowerCase())) {
    pts += 0.2;
  }
  if (part.imageUrl) {
    pts += 0.05;
  }

  // 4. Category-specific real hardware merit
  switch (part.category) {
    case "memory": {
      const fwl = computeFirstWordLatencyNs(part);
      if (fwl !== null) {
        if (fwl <= 10.2) {
          pts += 0.65;
          reasons.push(`${fwl}ns FWL`);
        } else if (fwl <= 11.5) {
          pts += 0.45;
        } else if (fwl <= 13.0) {
          pts += 0.2;
        } else if (fwl >= 15.0) {
          pts -= 0.2;
        }
      }
      if (part.specs.type === "DDR5") pts += 0.25;
      if ((part.specs.modules ?? 1) >= 2) {
        pts += 0.3;
        reasons.push("dual-channel kit");
      } else {
        pts -= 0.1;
      }
      const totalGb = (part.specs.modules ?? 0) * (part.specs.module_gb ?? 0);
      if (totalGb >= 32) pts += 0.25;
      else if (totalGb >= 16) pts += 0.1;
      else if (totalGb > 0 && totalGb <= 8) pts -= 0.2;
      if ((part.specs.speed_mt_s ?? 0) >= 6000) pts += 0.2;
      else if ((part.specs.speed_mt_s ?? 0) >= 5200) pts += 0.1;
      else if ((part.specs.speed_mt_s ?? 0) > 0 && (part.specs.speed_mt_s ?? 0) <= 2666) {
        pts -= 0.2;
      }
      if (part.specs.profile && part.specs.profile !== "none") pts += 0.1;
      break;
    }
    case "cpu": {
      if ((part.specs.cores ?? 0) >= 12) pts += 0.55;
      else if ((part.specs.cores ?? 0) >= 8) pts += 0.4;
      else if ((part.specs.cores ?? 0) >= 6) pts += 0.2;
      if (part.specs.socket === "AM5" || part.specs.socket === "LGA1851") pts += 0.25;
      if ((part.specs.pcie_gen ?? 0) >= 5) pts += 0.15;
      if (part.specs.igpu) pts += 0.1;
      break;
    }
    case "gpu": {
      if ((part.specs.vram_gb ?? 0) >= 16) pts += 0.6;
      else if ((part.specs.vram_gb ?? 0) >= 12) pts += 0.4;
      else if ((part.specs.vram_gb ?? 0) >= 8) pts += 0.15;
      else if ((part.specs.vram_gb ?? 0) > 0) pts -= 0.25;
      if (part.specs.nvenc || part.specs.cuda) pts += 0.15;
      break;
    }
    case "motherboard": {
      if (part.specs.wifi) pts += 0.3;
      if (part.specs.memory_type === "DDR5") pts += 0.25;
      if ((part.specs.m2_slots?.length ?? 0) >= 3) pts += 0.3;
      else if ((part.specs.m2_slots?.length ?? 0) >= 2) pts += 0.15;
      if (part.specs.bios_flashback) pts += 0.2;
      if ((part.specs.dimm_slots ?? 0) >= 4) pts += 0.15;
      break;
    }
    case "storage": {
      if (part.specs.interface === "nvme") pts += 0.35;
      if ((part.specs.pcie_gen ?? 0) >= 5) pts += 0.3;
      else if ((part.specs.pcie_gen ?? 0) >= 4) pts += 0.2;
      if (part.specs.dram_cache) pts += 0.3;
      if ((part.specs.capacity_gb ?? 0) >= 2000) pts += 0.25;
      else if ((part.specs.capacity_gb ?? 0) >= 1000) pts += 0.15;
      break;
    }
    case "psu": {
      if (part.specs.efficiency === "titanium" || part.specs.efficiency === "platinum") pts += 0.5;
      else if (part.specs.efficiency === "gold") pts += 0.35;
      else if (part.specs.efficiency === "bronze") pts += 0.1;
      if (part.specs.modular === "full") pts += 0.3;
      else if (part.specs.modular === "semi") pts += 0.15;
      if (part.specs.atx_version === "3.1") pts += 0.3;
      else if (part.specs.atx_version === "3.0") pts += 0.2;
      if ((part.specs.wattage_w ?? 0) >= 750) pts += 0.15;
      break;
    }
    case "cpu_cooler": {
      if (part.specs.type === "aio" && (part.specs.radiator_mm ?? 0) >= 240) pts += 0.4;
      else if ((part.specs.rated_tdp_w ?? 0) >= 220) pts += 0.35;
      else if ((part.specs.rated_tdp_w ?? 0) >= 150) pts += 0.2;
      if ((part.specs.sockets?.length ?? 0) >= 3) pts += 0.2;
      break;
    }
    case "case": {
      if ((part.specs.max_gpu_length_mm ?? 0) >= 380) pts += 0.35;
      else if ((part.specs.max_gpu_length_mm ?? 0) >= 340) pts += 0.2;
      if ((part.specs.included_fans ?? 0) >= 3) pts += 0.25;
      if ((part.specs.radiator_support?.top.length ?? 0) > 0) pts += 0.2;
      break;
    }
    case "ups": {
      if (part.specs.waveform === "pure_sine") pts += 0.6;
      if (part.specs.avr) pts += 0.2;
      if ((part.specs.va ?? 0) >= 1500) pts += 0.3;
      else if ((part.specs.va ?? 0) >= 1000) pts += 0.15;
      break;
    }
    case "monitor": {
      if (part.specs.panel === "oled") pts += 0.5;
      else if (part.specs.panel === "ips") pts += 0.25;
      if ((part.specs.refresh_hz ?? 0) >= 165) pts += 0.35;
      else if ((part.specs.refresh_hz ?? 0) >= 144) pts += 0.2;
      if (part.specs.resolution === "4k" || part.specs.resolution === "1440p") pts += 0.3;
      if (part.specs.adaptive_sync) pts += 0.15;
      break;
    }
  }

  if (part.releaseYear && part.releaseYear >= 2024) pts += 0.15;

  const clamped = Math.max(1.5, Math.min(5.0, Math.round(pts * 10) / 10));
  const stars = Math.max(1, Math.min(5, Math.round(clamped)));
  const detail =
    reasons.length > 0 ? reasons.slice(0, 3).join(" · ") : `${part.specConfidence} specs`;
  const label = `RigCraft Score ${clamped.toFixed(1)}/5 (${detail})`;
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
