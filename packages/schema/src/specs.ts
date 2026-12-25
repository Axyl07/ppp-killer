import { z } from "zod";
import { PART_CATEGORIES, type PartCategory } from "./constants.ts";

export const SpecConfidenceSchema = z.enum(["verified", "sourced", "community", "unverified"]);
export type SpecConfidence = z.infer<typeof SpecConfidenceSchema>;

export const PartStatusSchema = z.enum(["active", "eol", "hidden"]);
export type PartStatus = z.infer<typeof PartStatusSchema>;

export const SpecSourceSchema = z.object({
  url: z.string().url(),
  kind: z.enum(["manufacturer", "review", "retailer"]),
  retrievedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fields: z.array(z.string()).optional(),
});
export type SpecSource = z.infer<typeof SpecSourceSchema>;

export const CpuSocketSchema = z.enum(["AM4", "AM5", "LGA1700", "LGA1851"]);
export type CpuSocket = z.infer<typeof CpuSocketSchema>;

export const MemoryTypeSchema = z.enum(["DDR4", "DDR5"]);
export type MemoryType = z.infer<typeof MemoryTypeSchema>;

export const MoboFormFactorSchema = z.enum(["E-ATX", "ATX", "mATX", "Mini-ITX"]);
export type MoboFormFactor = z.infer<typeof MoboFormFactorSchema>;

export const PsuFormFactorSchema = z.enum(["ATX", "SFX", "SFX-L"]);
export type PsuFormFactor = z.infer<typeof PsuFormFactorSchema>;

export const RadiatorSizeSchema = z.union([
  z.literal(120),
  z.literal(240),
  z.literal(280),
  z.literal(360),
]);
export type RadiatorSize = z.infer<typeof RadiatorSizeSchema>;

export const CpuSpecSchema = z.object({
  socket: CpuSocketSchema.nullable(),
  family: z.string().min(1).nullable(),
  cores: z.number().int().positive().nullable(),
  threads: z.number().int().positive().nullable(),
  boost_ghz: z.number().positive().nullable(),
  tdp_w: z.number().int().positive().nullable(),
  peak_w: z.number().int().positive().nullable(),
  igpu: z.boolean().nullable(),
  memory_types: z.array(MemoryTypeSchema).nullable(),
  max_memory_mt_s: z
    .object({
      DDR4: z.number().int().positive().optional(),
      DDR5: z.number().int().positive().optional(),
    })
    .nullable(),
  pcie_gen: z.number().int().min(3).max(5).nullable(),
  bundled_cooler: z.boolean().nullable(),
  bundled_cooler_class_w: z.number().int().positive().nullable(),
});
export type CpuSpec = z.infer<typeof CpuSpecSchema>;

export const CpuCoolerSpecSchema = z.object({
  type: z.enum(["air", "aio"]).nullable(),
  sockets: z.array(CpuSocketSchema).nullable(),
  height_mm: z.number().positive().nullable(),
  radiator_mm: RadiatorSizeSchema.nullable(),
  radiator_thickness_mm: z.number().positive().nullable(),
  fan_thickness_mm: z.number().positive().nullable(),
  max_ram_height_mm: z.number().positive().nullable(),
  rated_tdp_w: z.number().int().positive().nullable(),
  fans: z.number().int().positive().nullable(),
});
export type CpuCoolerSpec = z.infer<typeof CpuCoolerSpecSchema>;

export const M2SlotSchema = z.object({
  lengths: z.array(z.enum(["2230", "2242", "2260", "2280", "22110"])).min(1),
  pcie_gen: z.number().int().min(3).max(5),
  disables_sata: z.array(z.number().int().positive()).optional(),
});

export const CpuSupportEntrySchema = z.object({
  family: z.string().min(1),
  out_of_box: z.boolean(),
  min_bios: z.string().min(1).optional(),
});

export const MotherboardSpecSchema = z.object({
  socket: CpuSocketSchema.nullable(),
  chipset: z.string().min(1).nullable(),
  form_factor: MoboFormFactorSchema.nullable(),
  memory_type: MemoryTypeSchema.nullable(),
  dimm_slots: z.number().int().min(2).max(8).nullable(),
  max_memory_gb: z.number().int().positive().nullable(),
  max_memory_mt_s: z.number().int().positive().nullable(),
  m2_slots: z.array(M2SlotSchema).nullable(),
  sata_ports: z.number().int().min(0).nullable(),
  eps_required: z.enum(["8", "8+4", "8+8"]).nullable(),
  wifi: z.boolean().nullable(),
  bt: z.boolean().nullable(),
  cpu_support: z.array(CpuSupportEntrySchema).nullable(),
  bios_flashback: z.boolean().nullable(),
});
export type MotherboardSpec = z.infer<typeof MotherboardSpecSchema>;

export const MemorySpecSchema = z.object({
  type: MemoryTypeSchema.nullable(),
  modules: z.number().int().min(1).max(4).nullable(),
  module_gb: z.number().int().positive().nullable(),
  speed_mt_s: z.number().int().positive().nullable(),
  cas_latency: z.number().int().positive().nullable(),
  height_mm: z.number().positive().nullable(),
  profile: z.enum(["XMP", "EXPO", "both", "none"]).nullable(),
});
export type MemorySpec = z.infer<typeof MemorySpecSchema>;

export const StorageSpecSchema = z.object({
  interface: z.enum(["nvme", "sata"]).nullable(),
  form_factor: z.enum(["m2_2230", "m2_2280", "m2_22110", "2_5", "3_5"]).nullable(),
  pcie_gen: z.number().int().min(3).max(5).nullable(),
  capacity_gb: z.number().int().positive().nullable(),
  dram_cache: z.boolean().nullable(),
  tbw: z.number().int().positive().nullable(),
});
export type StorageSpec = z.infer<typeof StorageSpecSchema>;

export const GpuPowerConnectorSchema = z.object({
  type: z.enum(["12V-2x6", "8pin", "6pin"]),
  count: z.number().int().positive(),
});

export const GpuSpecSchema = z.object({
  chip: z.string().min(1).nullable(),
  vram_gb: z.number().int().positive().nullable(),
  length_mm: z.number().positive().nullable(),
  height_mm: z.number().positive().nullable(),
  slots: z.number().positive().nullable(),
  tbp_w: z.number().int().positive().nullable(),
  power_connectors: z.array(GpuPowerConnectorSchema).nullable(),
  adapter_8pin_count: z.number().int().min(0).nullable(),
  vendor: z.enum(["nvidia", "amd", "intel"]).nullable(),
  nvenc: z.boolean().nullable(),
  cuda: z.boolean().nullable(),
  outputs: z
    .object({
      hdmi: z.number().int().min(0),
      dp: z.number().int().min(0),
    })
    .nullable(),
});
export type GpuSpec = z.infer<typeof GpuSpecSchema>;

export const CaseSpecSchema = z.object({
  mobo_form_factors: z.array(MoboFormFactorSchema).nullable(),
  psu_form_factors: z.array(PsuFormFactorSchema).nullable(),
  max_gpu_length_mm: z.number().positive().nullable(),
  max_gpu_length_front_rad_mm: z.number().positive().nullable(),
  max_gpu_slots: z.number().positive().nullable(),
  max_gpu_height_mm: z.number().positive().nullable(),
  max_cooler_height_mm: z.number().positive().nullable(),
  max_psu_length_mm: z.number().positive().nullable(),
  max_psu_length_with_cage_mm: z.number().positive().nullable(),
  radiator_support: z
    .object({
      front: z.array(RadiatorSizeSchema),
      top: z.array(RadiatorSizeSchema),
      side: z.array(RadiatorSizeSchema),
      rear: z.array(RadiatorSizeSchema),
    })
    .nullable(),
  bays_2_5: z.number().int().min(0).nullable(),
  bays_3_5: z.number().int().min(0).nullable(),
  included_fans: z.number().int().min(0).nullable(),
});
export type CaseSpec = z.infer<typeof CaseSpecSchema>;

export const PsuEfficiencySchema = z.enum([
  "bronze",
  "silver",
  "gold",
  "platinum",
  "titanium",
  "white",
  "none",
]);
export type PsuEfficiency = z.infer<typeof PsuEfficiencySchema>;

export const PsuSpecSchema = z.object({
  wattage_w: z.number().int().positive().nullable(),
  form_factor: PsuFormFactorSchema.nullable(),
  length_mm: z.number().positive().nullable(),
  efficiency: PsuEfficiencySchema.nullable(),
  modular: z.enum(["full", "semi", "non"]).nullable(),
  atx_version: z.enum(["2.x", "3.0", "3.1"]).nullable(),
  connectors: z
    .object({
      eps_8pin: z.number().int().min(0),
      pcie_8pin: z.number().int().min(0),
      v12_2x6: z.number().int().min(0),
      sata: z.number().int().min(0),
    })
    .nullable(),
  active_pfc: z.boolean().nullable(),
});
export type PsuSpec = z.infer<typeof PsuSpecSchema>;

export const UpsSpecSchema = z.object({
  va: z.number().int().positive().nullable(),
  watts: z.number().int().positive().nullable(),
  topology: z.enum(["offline", "line_interactive", "online"]).nullable(),
  waveform: z.enum(["pure_sine", "stepped_sine"]).nullable(),
  battery: z
    .object({
      voltage_v: z.number().positive(),
      ah: z.number().positive(),
      count: z.number().int().positive(),
    })
    .nullable(),
  outlets: z
    .object({
      indian_5a: z.number().int().min(0),
      iec: z.number().int().min(0),
    })
    .nullable(),
  avr: z.boolean().nullable(),
});
export type UpsSpec = z.infer<typeof UpsSpecSchema>;

export const MonitorSpecSchema = z.object({
  size_in: z.number().positive().nullable(),
  resolution: z.enum(["1080p", "1440p", "4k", "uw1440p"]).nullable(),
  refresh_hz: z.number().int().positive().nullable(),
  panel: z.enum(["ips", "va", "tn", "oled"]).nullable(),
  max_w: z.number().int().positive().nullable(),
  typical_w: z.number().int().positive().nullable(),
  adaptive_sync: z.boolean().nullable(),
});
export type MonitorSpec = z.infer<typeof MonitorSpecSchema>;

export const CpuPerfSchema = z.object({
  indices: z.object({
    gaming: z.number().positive(),
    st: z.number().positive(),
    mt: z.number().positive(),
  }),
  sources: z.array(SpecSourceSchema).min(1),
});
export type CpuPerf = z.infer<typeof CpuPerfSchema>;

export const GpuPerfSchema = z.object({
  indices: z.object({
    raster_1080: z.number().positive(),
    raster_1440: z.number().positive(),
    raster_4k: z.number().positive(),
  }),
  sources: z.array(SpecSourceSchema).min(1),
});
export type GpuPerf = z.infer<typeof GpuPerfSchema>;

export const SPEC_SCHEMAS_BY_CATEGORY = {
  cpu: CpuSpecSchema,
  cpu_cooler: CpuCoolerSpecSchema,
  motherboard: MotherboardSpecSchema,
  memory: MemorySpecSchema,
  storage: StorageSpecSchema,
  gpu: GpuSpecSchema,
  case: CaseSpecSchema,
  psu: PsuSpecSchema,
  ups: UpsSpecSchema,
  monitor: MonitorSpecSchema,
} as const;

const PartBaseFields = {
  id: z
    .string()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9_-]+$/),
  shortId: z.number().int().positive(),
  brandId: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9-]+$/),
  name: z.string().min(2).max(160),
  series: z.string().min(1).max(80).nullable().optional(),
  mpns: z.array(z.string().regex(/^[A-Z0-9]+$/)).default([]),
  releaseYear: z.number().int().min(2016).max(2027).nullable().optional(),
  specVersion: z.number().int().positive().default(1),
  specConfidence: SpecConfidenceSchema,
  specSources: z.array(SpecSourceSchema).default([]),
  status: PartStatusSchema.default("active"),
};

export const CatalogPartSchema = z.discriminatedUnion("category", [
  z.object({
    ...PartBaseFields,
    category: z.literal("cpu"),
    specs: CpuSpecSchema,
    perf: CpuPerfSchema.nullable().optional(),
  }),
  z.object({
    ...PartBaseFields,
    category: z.literal("cpu_cooler"),
    specs: CpuCoolerSpecSchema,
    perf: z.null().optional(),
  }),
  z.object({
    ...PartBaseFields,
    category: z.literal("motherboard"),
    specs: MotherboardSpecSchema,
    perf: z.null().optional(),
  }),
  z.object({
    ...PartBaseFields,
    category: z.literal("memory"),
    specs: MemorySpecSchema,
    perf: z.null().optional(),
  }),
  z.object({
    ...PartBaseFields,
    category: z.literal("storage"),
    specs: StorageSpecSchema,
    perf: z.null().optional(),
  }),
  z.object({
    ...PartBaseFields,
    category: z.literal("gpu"),
    specs: GpuSpecSchema,
    perf: GpuPerfSchema.nullable().optional(),
  }),
  z.object({
    ...PartBaseFields,
    category: z.literal("case"),
    specs: CaseSpecSchema,
    perf: z.null().optional(),
  }),
  z.object({
    ...PartBaseFields,
    category: z.literal("psu"),
    specs: PsuSpecSchema,
    perf: z.null().optional(),
  }),
  z.object({
    ...PartBaseFields,
    category: z.literal("ups"),
    specs: UpsSpecSchema,
    perf: z.null().optional(),
  }),
  z.object({
    ...PartBaseFields,
    category: z.literal("monitor"),
    specs: MonitorSpecSchema,
    perf: z.null().optional(),
  }),
]);

export type CatalogPart = z.infer<typeof CatalogPartSchema>;
export type PartByCategory<C extends PartCategory> = Extract<CatalogPart, { category: C }>;

/**
 * Primary fields required for compatibility checks per §8.
 * Note: cpu_cooler checks height_mm for air coolers and radiator_mm for AIOs.
 */
export function getMissingPrimaryFields(part: CatalogPart): string[] {
  const missing: string[] = [];
  const check = (obj: Record<string, unknown>, keys: readonly string[]) => {
    for (const key of keys) {
      const val = obj[key];
      if (val === null || val === undefined) {
        missing.push(key);
      }
    }
  };

  switch (part.category) {
    case "cpu":
      check(part.specs, ["socket", "peak_w", "igpu", "memory_types", "bundled_cooler"]);
      break;
    case "cpu_cooler":
      check(part.specs, ["type", "sockets"]);
      if (part.specs.type === "air" && part.specs.height_mm === null) missing.push("height_mm");
      if (part.specs.type === "aio" && part.specs.radiator_mm === null) missing.push("radiator_mm");
      break;
    case "motherboard":
      check(part.specs, [
        "socket",
        "form_factor",
        "memory_type",
        "dimm_slots",
        "max_memory_gb",
        "m2_slots",
        "sata_ports",
      ]);
      break;
    case "memory":
      check(part.specs, ["type", "modules", "module_gb"]);
      break;
    case "storage":
      check(part.specs, ["interface", "form_factor"]);
      break;
    case "gpu":
      check(part.specs, ["length_mm", "slots", "tbp_w", "power_connectors"]);
      break;
    case "case":
      check(part.specs, [
        "mobo_form_factors",
        "psu_form_factors",
        "max_gpu_length_mm",
        "max_cooler_height_mm",
        "max_psu_length_mm",
        "radiator_support",
      ]);
      break;
    case "psu":
      check(part.specs, ["wattage_w", "form_factor", "length_mm", "connectors"]);
      break;
    case "ups":
      check(part.specs, ["va", "watts", "waveform"]);
      break;
    case "monitor":
      check(part.specs, ["max_w"]);
      break;
  }

  return missing;
}

export function getPrimaryFieldTotalCount(part: CatalogPart): number {
  switch (part.category) {
    case "cpu":
      return 5;
    case "cpu_cooler":
      return 3;
    case "motherboard":
      return 7;
    case "memory":
      return 3;
    case "storage":
      return 2;
    case "gpu":
      return 4;
    case "case":
      return 6;
    case "psu":
      return 4;
    case "ups":
      return 3;
    case "monitor":
      return 1;
  }
}

export function isPartCategory(value: string): value is PartCategory {
  return (PART_CATEGORIES as readonly string[]).includes(value);
}
