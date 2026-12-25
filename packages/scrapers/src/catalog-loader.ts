import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type CatalogPart, CatalogPartSchema, PART_CATEGORIES } from "@rig/schema";
import type { MatchOverridesMap } from "./types.ts";

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(THIS_DIR, "../../..");

export function loadCuratedCatalog(rootDir = REPO_ROOT): CatalogPart[] {
  const catalogDir = join(rootDir, "data/catalog");
  const all: CatalogPart[] = [];
  for (const category of PART_CATEGORIES) {
    const filePath = join(catalogDir, `${category}.json`);
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as unknown[];
    for (const entry of raw) {
      all.push(CatalogPartSchema.parse(entry));
    }
  }
  return all;
}

export function loadMatchOverrides(rootDir = REPO_ROOT): MatchOverridesMap {
  const filePath = join(rootDir, "data/match-overrides.json");
  if (!existsSync(filePath)) return {};
  const raw = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: MatchOverridesMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

export function loadEnabledRetailerIds(rootDir = REPO_ROOT): Set<string> {
  const filePath = join(rootDir, "data/retailers.json");
  if (!existsSync(filePath)) return new Set();
  const raw = JSON.parse(readFileSync(filePath, "utf8")) as Array<{
    id: string;
    enabled?: boolean;
  }>;
  return new Set(raw.filter((r) => r.enabled === true).map((r) => r.id));
}

export function loadRetailerIdsByRunner(
  runner: "github" | "local",
  rootDir = REPO_ROOT,
): Set<string> {
  const filePath = join(rootDir, "data/retailers.json");
  if (!existsSync(filePath)) return new Set();
  const raw = JSON.parse(readFileSync(filePath, "utf8")) as Array<{
    id: string;
    enabled?: boolean;
    runner?: "github" | "local";
  }>;
  return new Set(
    raw.filter((r) => r.enabled === true && (r.runner ?? "github") === runner).map((r) => r.id),
  );
}
