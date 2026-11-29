import type { BuildV1, CatalogPart, PartByCategory } from "@rig/schema";
import type { ResolvedBuild } from "./types.ts";

export function createEmptyResolvedBuild(): ResolvedBuild {
  return {
    memory: [],
    storage: [],
    monitor: [],
  };
}

export function isBuildEmpty(build: ResolvedBuild): boolean {
  return (
    !build.cpu &&
    !build.cpu_cooler &&
    !build.motherboard &&
    !build.gpu &&
    !build.case &&
    !build.psu &&
    !build.ups &&
    build.memory.length === 0 &&
    build.storage.length === 0 &&
    build.monitor.length === 0
  );
}

export function resolveBuild(
  build: BuildV1,
  catalogById: ReadonlyMap<string, CatalogPart>,
): ResolvedBuild {
  const resolved = createEmptyResolvedBuild();

  const getTyped = <C extends CatalogPart["category"]>(
    id: string | undefined,
    cat: C,
  ): PartByCategory<C> | undefined => {
    if (!id) return undefined;
    const found = catalogById.get(id);
    if (!found || found.category !== cat) return undefined;
    return found as PartByCategory<C>;
  };

  resolved.cpu = getTyped(build.items.cpu, "cpu");
  resolved.cpu_cooler = getTyped(build.items.cpu_cooler, "cpu_cooler");
  resolved.motherboard = getTyped(build.items.motherboard, "motherboard");
  resolved.gpu = getTyped(build.items.gpu, "gpu");
  resolved.case = getTyped(build.items.case, "case");
  resolved.psu = getTyped(build.items.psu, "psu");
  resolved.ups = getTyped(build.items.ups, "ups");

  for (const m of build.items.memory) {
    const part = getTyped(m.id, "memory");
    if (part) resolved.memory.push({ part, qty: m.qty });
  }
  for (const s of build.items.storage) {
    const part = getTyped(s.id, "storage");
    if (part) resolved.storage.push({ part, qty: s.qty });
  }
  for (const d of build.items.monitor) {
    const part = getTyped(d.id, "monitor");
    if (part) resolved.monitor.push({ part, qty: d.qty });
  }

  return resolved;
}
