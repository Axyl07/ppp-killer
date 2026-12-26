import type { PartCategory } from "@rig/schema";
import type { CatalogSnapshotPart } from "./catalog-types";
import { computeFirstWordLatencyNs } from "./format-spec";

export interface MultiCheckboxFilterDef {
  id: string;
  label: string;
  extract: (part: CatalogSnapshotPart) => string[];
}

export interface RangeSliderFilterDef {
  id: string;
  label: string;
  step: number;
  unit: string;
  format: (v: number) => string;
  extract: (part: CatalogSnapshotPart) => number | null;
}

export interface CategoryFilterSchema {
  checkboxGroups: MultiCheckboxFilterDef[];
  rangeSliders: RangeSliderFilterDef[];
}

function formatMemoryModules(part: CatalogSnapshotPart): string[] {
  if (part.category !== "memory") return [];
  const { modules, module_gb } = part.specs;
  if (!modules || !module_gb) return [];
  return [`${modules} × ${module_gb}GB`];
}

function formatStorageCapacity(part: CatalogSnapshotPart): string[] {
  if (part.category !== "storage" || !part.specs.capacity_gb) return [];
  const gb = part.specs.capacity_gb;
  if (gb >= 4000) return ["4TB+"];
  if (gb >= 2000) return ["2TB"];
  if (gb >= 1000) return ["1TB"];
  if (gb >= 480) return ["500GB"];
  return ["<500GB"];
}

function formatStorageFormFactor(part: CatalogSnapshotPart): string[] {
  if (part.category !== "storage" || !part.specs.form_factor) return [];
  const map: Record<string, string> = {
    m2_2280: "M.2 2280",
    m2_2230: "M.2 2230",
    m2_22110: "M.2 22110",
    "2_5": '2.5"',
    "3_5": '3.5"',
  };
  return [map[part.specs.form_factor] ?? part.specs.form_factor];
}

export function getCategoryFilterSchema(category: PartCategory): CategoryFilterSchema {
  switch (category) {
    case "memory":
      return {
        checkboxGroups: [
          {
            id: "mem_type",
            label: "Memory Type",
            extract: (p) => (p.category === "memory" && p.specs.type ? [p.specs.type] : []),
          },
          {
            id: "mem_modules",
            label: "Modules",
            extract: formatMemoryModules,
          },
          {
            id: "mem_profile",
            label: "OC Profile",
            extract: (p) =>
              p.category === "memory" && p.specs.profile && p.specs.profile !== "none"
                ? [p.specs.profile === "both" ? "XMP / EXPO" : p.specs.profile]
                : [],
          },
        ],
        rangeSliders: [
          {
            id: "mem_speed",
            label: "Speed (MT/s)",
            step: 200,
            unit: "MT/s",
            format: (v) => `${v} MT/s`,
            extract: (p) => (p.category === "memory" ? (p.specs.speed_mt_s ?? null) : null),
          },
          {
            id: "mem_fwl",
            label: "First Word Latency",
            step: 0.5,
            unit: "ns",
            format: (v) => `${Number.isInteger(v) ? v : v.toFixed(1)} ns`,
            extract: (p) => computeFirstWordLatencyNs(p),
          },
          {
            id: "mem_cl",
            label: "CAS Latency",
            step: 1,
            unit: "CL",
            format: (v) => `CL${v}`,
            extract: (p) => (p.category === "memory" ? (p.specs.cas_latency ?? null) : null),
          },
        ],
      };

    case "cpu":
      return {
        checkboxGroups: [
          {
            id: "cpu_socket",
            label: "Socket",
            extract: (p) => (p.category === "cpu" && p.specs.socket ? [p.specs.socket] : []),
          },
          {
            id: "cpu_igpu",
            label: "Integrated Graphics",
            extract: (p) =>
              p.category === "cpu" && p.specs.igpu !== null
                ? [p.specs.igpu ? "With iGPU" : "No iGPU"]
                : [],
          },
        ],
        rangeSliders: [
          {
            id: "cpu_cores",
            label: "Core Count",
            step: 2,
            unit: "cores",
            format: (v) => `${v}C`,
            extract: (p) => (p.category === "cpu" ? (p.specs.cores ?? null) : null),
          },
          {
            id: "cpu_tdp",
            label: "TDP (W)",
            step: 5,
            unit: "W",
            format: (v) => `${v} W`,
            extract: (p) => (p.category === "cpu" ? (p.specs.tdp_w ?? null) : null),
          },
        ],
      };

    case "motherboard":
      return {
        checkboxGroups: [
          {
            id: "mobo_socket",
            label: "Socket",
            extract: (p) =>
              p.category === "motherboard" && p.specs.socket ? [p.specs.socket] : [],
          },
          {
            id: "mobo_ff",
            label: "Form Factor",
            extract: (p) =>
              p.category === "motherboard" && p.specs.form_factor ? [p.specs.form_factor] : [],
          },
          {
            id: "mobo_mem",
            label: "Memory Type",
            extract: (p) =>
              p.category === "motherboard" && p.specs.memory_type ? [p.specs.memory_type] : [],
          },
          {
            id: "mobo_wifi",
            label: "Wireless Networking",
            extract: (p) =>
              p.category === "motherboard" && p.specs.wifi !== null
                ? [p.specs.wifi ? "Built-in Wi-Fi" : "No Wi-Fi"]
                : [],
          },
        ],
        rangeSliders: [],
      };

    case "gpu":
      return {
        checkboxGroups: [
          {
            id: "gpu_vendor",
            label: "Chipset Vendor",
            extract: (p) => {
              if (p.category !== "gpu" || !p.specs.vendor) return [];
              if (p.specs.vendor === "nvidia") return ["NVIDIA"];
              if (p.specs.vendor === "amd") return ["AMD"];
              return ["Intel"];
            },
          },
          {
            id: "gpu_vram",
            label: "Memory (VRAM)",
            extract: (p) =>
              p.category === "gpu" && p.specs.vram_gb ? [`${p.specs.vram_gb} GB`] : [],
          },
        ],
        rangeSliders: [
          {
            id: "gpu_len",
            label: "Card Length",
            step: 10,
            unit: "mm",
            format: (v) => `${v} mm`,
            extract: (p) => (p.category === "gpu" ? (p.specs.length_mm ?? null) : null),
          },
          {
            id: "gpu_tbp",
            label: "Board Power (TBP)",
            step: 10,
            unit: "W",
            format: (v) => `${v} W`,
            extract: (p) => (p.category === "gpu" ? (p.specs.tbp_w ?? null) : null),
          },
        ],
      };

    case "storage":
      return {
        checkboxGroups: [
          {
            id: "sto_iface",
            label: "Interface",
            extract: (p) =>
              p.category === "storage" && p.specs.interface
                ? [p.specs.interface.toUpperCase()]
                : [],
          },
          {
            id: "sto_cap",
            label: "Capacity",
            extract: formatStorageCapacity,
          },
          {
            id: "sto_ff",
            label: "Form Factor",
            extract: formatStorageFormFactor,
          },
        ],
        rangeSliders: [],
      };

    case "cpu_cooler":
      return {
        checkboxGroups: [
          {
            id: "cooler_type",
            label: "Cooler Type",
            extract: (p) =>
              p.category === "cpu_cooler" && p.specs.type
                ? [p.specs.type === "aio" ? "Liquid (AIO)" : "Air"]
                : [],
          },
          {
            id: "cooler_rad",
            label: "Radiator Size",
            extract: (p) =>
              p.category === "cpu_cooler" && p.specs.radiator_mm
                ? [`${p.specs.radiator_mm} mm`]
                : [],
          },
        ],
        rangeSliders: [
          {
            id: "cooler_height",
            label: "Air Cooler Height",
            step: 5,
            unit: "mm",
            format: (v) => `${v} mm`,
            extract: (p) => (p.category === "cpu_cooler" ? (p.specs.height_mm ?? null) : null),
          },
        ],
      };

    case "case":
      return {
        checkboxGroups: [
          {
            id: "case_ff",
            label: "Motherboard Support",
            extract: (p) =>
              p.category === "case" && p.specs.mobo_form_factors ? p.specs.mobo_form_factors : [],
          },
          {
            id: "case_psu_ff",
            label: "PSU Form Factor",
            extract: (p) =>
              p.category === "case" && p.specs.psu_form_factors ? p.specs.psu_form_factors : [],
          },
        ],
        rangeSliders: [
          {
            id: "case_max_gpu",
            label: "Max GPU Length",
            step: 10,
            unit: "mm",
            format: (v) => `${v} mm`,
            extract: (p) => (p.category === "case" ? (p.specs.max_gpu_length_mm ?? null) : null),
          },
        ],
      };

    case "psu":
      return {
        checkboxGroups: [
          {
            id: "psu_eff",
            label: "Efficiency Rating",
            extract: (p) =>
              p.category === "psu" && p.specs.efficiency && p.specs.efficiency !== "none"
                ? [`80+ ${p.specs.efficiency[0]?.toUpperCase()}${p.specs.efficiency.slice(1)}`]
                : [],
          },
          {
            id: "psu_mod",
            label: "Modularity",
            extract: (p) =>
              p.category === "psu" && p.specs.modular
                ? [`${p.specs.modular[0]?.toUpperCase()}${p.specs.modular.slice(1)}`]
                : [],
          },
          {
            id: "psu_atx",
            label: "ATX Version",
            extract: (p) =>
              p.category === "psu" && p.specs.atx_version ? [`ATX ${p.specs.atx_version}`] : [],
          },
          {
            id: "psu_ff",
            label: "Form Factor",
            extract: (p) =>
              p.category === "psu" && p.specs.form_factor ? [p.specs.form_factor] : [],
          },
        ],
        rangeSliders: [
          {
            id: "psu_watt",
            label: "Wattage",
            step: 50,
            unit: "W",
            format: (v) => `${v} W`,
            extract: (p) => (p.category === "psu" ? (p.specs.wattage_w ?? null) : null),
          },
        ],
      };

    case "ups":
      return {
        checkboxGroups: [
          {
            id: "ups_wave",
            label: "Waveform",
            extract: (p) =>
              p.category === "ups" && p.specs.waveform
                ? [p.specs.waveform === "pure_sine" ? "Pure Sine" : "Stepped Sine"]
                : [],
          },
        ],
        rangeSliders: [
          {
            id: "ups_va",
            label: "Capacity (VA)",
            step: 100,
            unit: "VA",
            format: (v) => `${v} VA`,
            extract: (p) => (p.category === "ups" ? (p.specs.va ?? null) : null),
          },
        ],
      };

    case "monitor":
      return {
        checkboxGroups: [
          {
            id: "mon_res",
            label: "Resolution",
            extract: (p) =>
              p.category === "monitor" && p.specs.resolution
                ? [p.specs.resolution.toUpperCase()]
                : [],
          },
          {
            id: "mon_panel",
            label: "Panel Type",
            extract: (p) =>
              p.category === "monitor" && p.specs.panel ? [p.specs.panel.toUpperCase()] : [],
          },
        ],
        rangeSliders: [
          {
            id: "mon_hz",
            label: "Refresh Rate",
            step: 10,
            unit: "Hz",
            format: (v) => `${v} Hz`,
            extract: (p) => (p.category === "monitor" ? (p.specs.refresh_hz ?? null) : null),
          },
        ],
      };
  }
}
