import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type CatalogPart,
  CatalogPartSchema,
  PART_CATEGORIES,
  type PartByCategory,
} from "@rig/schema";
import { createEmptyResolvedBuild, type ResolvedBuild } from "../src/index.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, "../../..");

let cachedCatalog: Map<string, CatalogPart> | null = null;

export function loadCatalogMap(): Map<string, CatalogPart> {
  if (cachedCatalog) return cachedCatalog;
  const map = new Map<string, CatalogPart>();
  for (const cat of PART_CATEGORIES) {
    const raw = JSON.parse(
      readFileSync(join(REPO_ROOT, `data/catalog/${cat}.json`), "utf8"),
    ) as unknown[];
    for (const item of raw) {
      const parsed = CatalogPartSchema.parse(item);
      map.set(parsed.id, parsed);
    }
  }
  cachedCatalog = map;
  return map;
}

export function getPart<C extends CatalogPart["category"]>(id: string, cat: C): PartByCategory<C> {
  const found = loadCatalogMap().get(id);
  if (!found || found.category !== cat) {
    throw new Error(`Missing test part ${id} (${cat})`);
  }
  return structuredClone(found) as PartByCategory<C>;
}

export function getAllByCategory<C extends CatalogPart["category"]>(cat: C): PartByCategory<C>[] {
  return [...loadCatalogMap().values()].filter((p): p is PartByCategory<C> => p.category === cat);
}

export function makeCleanMidrangeBuild(): ResolvedBuild {
  return {
    ...createEmptyResolvedBuild(),
    cpu: getPart("cpu-amd-r5-7600", "cpu"),
    cpu_cooler: getPart("cooler-deepcool-ak400", "cpu_cooler"),
    motherboard: getPart("mobo-msi-pro-b650m-a-wifi", "motherboard"),
    memory: [{ part: getPart("ram-gskill-flare-32g-2x16-ddr5-6000-cl30", "memory"), qty: 1 }],
    storage: [{ part: getPart("ssd-wd-sn580-1tb", "storage"), qty: 1 }],
    gpu: getPart("gpu-msi-rtx-5070-ventus-2x-oc-12g", "gpu"),
    case: getPart("case-lianli-lancool-216", "case"),
    psu: getPart("psu-deepcool-pn750m", "psu"),
  };
}
