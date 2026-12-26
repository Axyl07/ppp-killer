import { evaluateBuild, resolveBuild } from "@rig/engine";
import { type CartItem, optimizeCart, type PricedOffer } from "@rig/pricing";
import { type FeaturedBuild, FeaturedBuildSchema } from "@rig/recommender";
import {
  type BuildExportRow,
  type BuildV1,
  type CatalogPart,
  PART_CATEGORIES,
  type PartCategory,
} from "@rig/schema";
import { unstable_cache } from "next/cache";
import creator50k from "../../../data/featured/creator-50k.json";
import creator80k from "../../../data/featured/creator-80k.json";
import creator120k from "../../../data/featured/creator-120k.json";
import creator200k from "../../../data/featured/creator-200k.json";
import gaming50k from "../../../data/featured/gaming-50k.json";
import gaming80k from "../../../data/featured/gaming-80k.json";
import gaming120k from "../../../data/featured/gaming-120k.json";
import gaming200k from "../../../data/featured/gaming-200k.json";
import { buildCatalogSnapshot } from "./catalog-server";
import type { CatalogSnapshotPart } from "./catalog-types";
import { isDemoMode } from "./now";

const RAW_FEATURED_BUILDS: readonly unknown[] = [
  gaming50k,
  creator50k,
  gaming80k,
  creator80k,
  gaming120k,
  creator120k,
  gaming200k,
  creator200k,
];

export function loadFeaturedBuilds(): FeaturedBuild[] {
  const items = RAW_FEATURED_BUILDS.map((raw) => FeaturedBuildSchema.parse(raw));
  return items.sort((a, b) => {
    if (a.targetBudgetInr !== b.targetBudgetInr) return a.targetBudgetInr - b.targetBudgetInr;
    if (a.tier !== b.tier) return a.tier === "gaming" ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}

function collectOrderedBuildRows(
  build: BuildV1,
): { category: PartCategory; id: string; qty: number }[] {
  const out: { category: PartCategory; id: string; qty: number }[] = [];
  for (const cat of PART_CATEGORIES) {
    if (cat === "memory" || cat === "storage" || cat === "monitor") {
      for (const entry of build.items[cat]) {
        out.push({ category: cat, id: entry.id, qty: entry.qty });
      }
    } else {
      const id = build.items[cat];
      if (id) out.push({ category: cat, id, qty: 1 });
    }
  }
  return out;
}

export interface HydratedFeaturedRow extends BuildExportRow {
  partId: string;
  url?: string;
}

export interface HydratedFeaturedBuild {
  featured: FeaturedBuild;
  rows: HydratedFeaturedRow[];
  totalInr: number | null;
  allPriced: boolean;
  dcPeakW: number;
  psuWattageW: number | null;
  errorCount: number;
  warningCount: number;
  compatSummary: string;
  cpuName: string;
  gpuName: string;
}

async function computeHydratedFeaturedBuilds(): Promise<HydratedFeaturedBuild[]> {
  const featuredList = loadFeaturedBuilds();
  const snapshot = await buildCatalogSnapshot();
  const now = new Date(snapshot.generatedAt);

  const partMap = new Map<string, CatalogPart>();
  const snapMap = new Map<string, CatalogSnapshotPart>();
  const offersMap = new Map<string, readonly PricedOffer[]>();
  for (const p of snapshot.parts) {
    partMap.set(p.id, p);
    snapMap.set(p.id, p);
    offersMap.set(p.id, p.offers);
  }

  return featuredList.map((featured) => {
    const resolved = resolveBuild(featured.build, partMap);
    const evaluation = evaluateBuild(resolved);
    const ordered = collectOrderedBuildRows(featured.build);

    const cartItems: CartItem[] = ordered.map((item) => ({
      partId: item.id,
      qty: item.qty,
    }));
    const optimization = optimizeCart("split", cartItems, offersMap, now);

    const rows: HydratedFeaturedRow[] = ordered.map((item) => {
      const sp = snapMap.get(item.id);
      const assigned = optimization.assignments[item.id];
      const retailerName = assigned
        ? (snapshot.retailers[assigned.retailerId]?.name ?? assigned.retailerId)
        : "Unavailable";
      return {
        category: item.category,
        partId: item.id,
        name: sp?.name ?? item.id,
        storeName: retailerName,
        priceInr: assigned ? assigned.lineTotalInr : null,
        url: assigned?.url,
        qty: item.qty,
      };
    });

    const hasAnyPrice = Object.keys(optimization.assignments).length > 0;
    const errorCount = evaluation.issues.filter((i) => i.severity === "error").length;
    const warningCount = evaluation.issues.filter((i) => i.severity === "warning").length;
    const compatSummary =
      errorCount > 0
        ? `${errorCount} error${errorCount === 1 ? "" : "s"}`
        : warningCount > 0
          ? `Compatible (${warningCount} warning${warningCount === 1 ? "" : "s"})`
          : "Compatible (0 errors)";

    return {
      featured,
      rows,
      totalInr: hasAnyPrice ? optimization.totalInr : null,
      allPriced: optimization.uncoveredPartIds.length === 0 && hasAnyPrice,
      dcPeakW: evaluation.power.dcPeakW,
      psuWattageW: evaluation.power.psuWattageW,
      errorCount,
      warningCount,
      compatSummary,
      cpuName: resolved.cpu?.name ?? "—",
      gpuName: resolved.gpu?.name ?? "Integrated Graphics",
    };
  });
}

const FEATURED_MEM_TTL_MS = 5 * 60 * 1000;
const featuredMemCache = new Map<string, { expiresAt: number; data: HydratedFeaturedBuild[] }>();

export async function getHydratedFeaturedBuilds(): Promise<HydratedFeaturedBuild[]> {
  const demo = isDemoMode();
  const clockKey = process.env.APP_NOW ?? "live";
  const memKey = `${demo}:${clockKey}`;

  if (clockKey === "live") {
    const hit = featuredMemCache.get(memKey);
    if (hit && hit.expiresAt > Date.now()) return hit.data;
  }

  let data: HydratedFeaturedBuild[];
  try {
    const cached = unstable_cache(
      () => computeHydratedFeaturedBuilds(),
      ["rig-featured-builds", String(demo), clockKey],
      { tags: ["catalog", "prices"], revalidate: 600 },
    );
    data = await cached();
  } catch {
    data = await computeHydratedFeaturedBuilds();
  }

  if (clockKey === "live") {
    featuredMemCache.set(memKey, { expiresAt: Date.now() + FEATURED_MEM_TTL_MS, data });
  }
  return data;
}

export async function getHydratedFeaturedBuildById(
  id: string,
): Promise<HydratedFeaturedBuild | null> {
  const all = await getHydratedFeaturedBuilds();
  return all.find((item) => item.featured.id === id) ?? null;
}
