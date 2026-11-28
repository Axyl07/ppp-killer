export const APP_NAME = "RigCraft IN";

export const PART_CATEGORIES = [
  "cpu",
  "cpu_cooler",
  "motherboard",
  "memory",
  "storage",
  "gpu",
  "case",
  "psu",
  "ups",
  "monitor",
] as const;

export type PartCategory = (typeof PART_CATEGORIES)[number];

export const CORE_CATEGORIES = [
  "cpu",
  "cpu_cooler",
  "motherboard",
  "memory",
  "storage",
  "gpu",
  "case",
  "psu",
] as const satisfies readonly PartCategory[];

export const SECONDARY_CATEGORIES = ["ups", "monitor"] as const satisfies readonly PartCategory[];

export const CATEGORY_LABELS: Record<PartCategory, string> = {
  cpu: "CPU",
  cpu_cooler: "CPU Cooler",
  motherboard: "Motherboard",
  memory: "Memory (RAM)",
  storage: "Storage",
  gpu: "Graphics Card",
  case: "Case",
  psu: "Power Supply",
  ups: "UPS / Power Backup",
  monitor: "Monitor",
};

export const CATEGORY_SLOT_CODES: Record<PartCategory, string> = {
  cpu: "c",
  cpu_cooler: "k",
  motherboard: "b",
  memory: "m",
  storage: "s",
  gpu: "g",
  case: "x",
  psu: "p",
  ups: "u",
  monitor: "d",
};

export const SLOT_CODE_TO_CATEGORY: Record<string, PartCategory> = {
  c: "cpu",
  k: "cpu_cooler",
  b: "motherboard",
  m: "memory",
  s: "storage",
  g: "gpu",
  x: "case",
  p: "psu",
  u: "ups",
  d: "monitor",
};
