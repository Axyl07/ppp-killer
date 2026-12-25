import { getDb, sharedBuilds } from "@rig/db";
import { type Evaluation, evaluateBuild, resolveBuild } from "@rig/engine";
import {
  type CartItem,
  type OptimizerMode,
  type OptimizerResult,
  optimizeCart,
  type PricedOffer,
} from "@rig/pricing";
import {
  type BuildExportRow,
  type BuildV1,
  BuildV1Schema,
  type PartByCategory,
  type PartCategory,
} from "@rig/schema";
import { eq, sql } from "drizzle-orm";
import { buildCatalogSnapshot } from "./catalog-server";
import type { CatalogSnapshot, CatalogSnapshotPart } from "./catalog-types";
import { formatKeySpec } from "./format-spec";

export interface SharedBuildRecord {
  slug: string;
  build: BuildV1;
  createdAt: Date;
  hits: number;
}

export interface HydratedSharedBuild {
  slug: string;
  build: BuildV1;
  createdAtIso: string;
  hits: number;
  catalog: CatalogSnapshot;
  evaluation: Evaluation;
  optimization: OptimizerResult;
  optMode: OptimizerMode;
  upsSummary: string;
  compatibilityNotes: string[];
  rows: Array<
    BuildExportRow & {
      partId: string;
      keySpec: string;
      url?: string;
      specConfidence: CatalogSnapshotPart["specConfidence"];
    }
  >;
  compatSummary: string;
}

export async function getSharedBuildRecord(
  slug: string,
  bumpHits = false,
): Promise<SharedBuildRecord | null> {
  if (!/^[0-9A-Za-z]{6,20}$/.test(slug)) return null;
  const db = getDb();
  const rows = await db.select().from(sharedBuilds).where(eq(sharedBuilds.slug, slug)).limit(1);

  const row = rows[0];
  if (!row) return null;

  const parsed = BuildV1Schema.safeParse(row.build);
  if (!parsed.success) return null;

  if (bumpHits) {
    void db
      .update(sharedBuilds)
      .set({
        hits: sql`${sharedBuilds.hits} + 1`,
        lastAccessedAt: new Date(),
      })
      .where(eq(sharedBuilds.slug, slug))
      .catch(() => {});
  }

  return {
    slug: row.slug,
    build: parsed.data,
    createdAt: row.createdAt,
    hits: row.hits,
  };
}

export async function hydrateBuildForExport(
  build: BuildV1,
  opts?: {
    slug?: string;
    createdAtIso?: string;
    hits?: number;
    mode?: OptimizerMode;
  },
): Promise<HydratedSharedBuild> {
  const includeIds: string[] = [];
  if (build.items.cpu) includeIds.push(build.items.cpu);
  if (build.items.cpu_cooler) includeIds.push(build.items.cpu_cooler);
  if (build.items.motherboard) includeIds.push(build.items.motherboard);
  if (build.items.gpu) includeIds.push(build.items.gpu);
  if (build.items.case) includeIds.push(build.items.case);
  if (build.items.psu) includeIds.push(build.items.psu);
  if (build.items.ups) includeIds.push(build.items.ups);
  for (const m of build.items.memory) includeIds.push(m.id);
  for (const s of build.items.storage) includeIds.push(s.id);
  for (const mon of build.items.monitor) includeIds.push(mon.id);

  const catalog = await buildCatalogSnapshot({ includeIds });

  const byId = new Map<string, CatalogSnapshotPart>();
  const offersMap = new Map<string, readonly PricedOffer[]>();
  const upsCatalog: PartByCategory<"ups">[] = [];

  for (const part of catalog.parts) {
    byId.set(part.id, part);
    offersMap.set(part.id, part.offers);
    if (part.category === "ups") {
      upsCatalog.push(part as PartByCategory<"ups">);
    }
  }

  const resolved = resolveBuild(build, byId);
  const evaluation = evaluateBuild(resolved, { upsCatalog });

  const cartItems: CartItem[] = [];
  const orderedSlots: Array<{ category: PartCategory; id: string; qty: number }> = [];
  const pushSingle = (category: PartCategory, id: string | undefined) => {
    if (!id) return;
    cartItems.push({ partId: id, qty: 1 });
    orderedSlots.push({ category, id, qty: 1 });
  };
  pushSingle("cpu", build.items.cpu);
  pushSingle("cpu_cooler", build.items.cpu_cooler);
  pushSingle("motherboard", build.items.motherboard);
  for (const m of build.items.memory) {
    cartItems.push({ partId: m.id, qty: m.qty });
    orderedSlots.push({ category: "memory", id: m.id, qty: m.qty });
  }
  for (const s of build.items.storage) {
    cartItems.push({ partId: s.id, qty: s.qty });
    orderedSlots.push({ category: "storage", id: s.id, qty: s.qty });
  }
  pushSingle("gpu", build.items.gpu);
  pushSingle("case", build.items.case);
  pushSingle("psu", build.items.psu);
  pushSingle("ups", build.items.ups);
  for (const d of build.items.monitor) {
    cartItems.push({ partId: d.id, qty: d.qty });
    orderedSlots.push({ category: "monitor", id: d.id, qty: d.qty });
  }

  const mode = opts?.mode ?? "split";
  const optimization = optimizeCart(mode, cartItems, offersMap, new Date(catalog.generatedAt));

  const rows = orderedSlots.map(({ category, id, qty }) => {
    const part = byId.get(id);
    const assigned = optimization.assignments[id];
    const storeName = assigned
      ? (catalog.retailers[assigned.retailerId]?.name ?? assigned.retailerId)
      : "Unavailable";
    return {
      partId: id,
      category,
      name: part?.name ?? id,
      keySpec: part ? formatKeySpec(part) : "—",
      qty,
      storeName,
      priceInr: assigned ? assigned.lineTotalInr : null,
      url: assigned?.url,
      specConfidence: part?.specConfidence ?? "unverified",
    };
  });

  const errorCount = evaluation.issues.filter((i) => i.severity === "error").length;
  const warnCount = evaluation.issues.filter((i) => i.severity === "warning").length;
  const compatSummary =
    errorCount > 0
      ? `${errorCount} compatibility ${errorCount === 1 ? "error" : "errors"}`
      : evaluation.unverifiedCount > 0
        ? `${evaluation.unverifiedCount} unverified clearance check(s)`
        : warnCount > 0
          ? `${warnCount} ${warnCount === 1 ? "warning" : "warnings"}`
          : "Compatible (0 errors)";

  const upsSummary = (() => {
    const ups = evaluation.ups;
    if (!ups || evaluation.power.dcPeakW === 0) return "—";
    if (resolved.ups && ups.runtimeLabel) {
      return `${ups.acPeakW} W AC · ${ups.runtimeLabel}`;
    }
    const firstRecId = ups.recommendedUpsIds[0];
    const firstRec = firstRecId ? byId.get(firstRecId) : undefined;
    if (firstRec && firstRec.category === "ups" && firstRec.specs.va) {
      return `${firstRec.specs.va}VA / ${firstRec.specs.watts}W (${ups.acPeakW} W AC)`;
    }
    return `>= ${ups.fallbackVA} VA (${ups.acPeakW} W AC)`;
  })();

  const compatibilityNotes = evaluation.issues.map(
    (issue) =>
      `[${issue.severity.toUpperCase()} · ${issue.ruleId}] ${issue.title}: ${issue.detail}`,
  );

  return {
    slug: opts?.slug ?? "custom",
    build,
    createdAtIso: opts?.createdAtIso ?? new Date().toISOString(),
    hits: opts?.hits ?? 0,
    catalog,
    evaluation,
    optimization,
    optMode: mode,
    upsSummary,
    compatibilityNotes,
    rows,
    compatSummary,
  };
}

export async function getHydratedSharedBuild(
  slug: string,
  bumpHits = false,
): Promise<HydratedSharedBuild | null> {
  const record = await getSharedBuildRecord(slug, bumpHits);
  if (!record) return null;

  return hydrateBuildForExport(record.build, {
    slug: record.slug,
    createdAtIso: record.createdAt.toISOString(),
    hits: record.hits,
    mode: "split",
  });
}
