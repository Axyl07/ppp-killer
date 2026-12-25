"use client";

import type { PartCategory } from "@rig/schema";
import { useEffect, useState } from "react";
import type { CatalogSnapshot } from "./catalog-types";

let cachedSnapshot: CatalogSnapshot | null = null;
let inflightPromise: Promise<CatalogSnapshot> | null = null;

const categoryCache = new Map<PartCategory, CatalogSnapshot>();
const categoryInflight = new Map<PartCategory, Promise<CatalogSnapshot>>();

function mergeIntoCachedSnapshot(incoming: CatalogSnapshot): CatalogSnapshot {
  if (!cachedSnapshot) {
    cachedSnapshot = incoming;
    return incoming;
  }
  const byId = new Map(cachedSnapshot.parts.map((p) => [p.id, p]));
  for (const p of incoming.parts) {
    byId.set(p.id, p);
  }
  cachedSnapshot = {
    generatedAt: incoming.generatedAt,
    demo: incoming.demo,
    retailers: { ...cachedSnapshot.retailers, ...incoming.retailers },
    parts: [...byId.values()],
  };
  return cachedSnapshot;
}

export function fetchCatalogSnapshot(extraIds?: readonly string[]): Promise<CatalogSnapshot> {
  const missingIds = (extraIds ?? []).filter(
    (id) => !cachedSnapshot?.parts.some((p) => p.id === id),
  );

  if (cachedSnapshot && missingIds.length === 0) {
    return Promise.resolve(cachedSnapshot);
  }

  if (missingIds.length > 0) {
    const query = encodeURIComponent([...new Set(missingIds)].sort().join(","));
    return fetch(`/api/catalog?ids=${query}`).then(async (res) => {
      if (!res.ok) throw new Error(`Catalog fetch failed (${res.status})`);
      const data = (await res.json()) as CatalogSnapshot;
      return mergeIntoCachedSnapshot(data);
    });
  }

  if (!inflightPromise) {
    inflightPromise = fetch("/api/catalog")
      .then(async (res) => {
        if (!res.ok) throw new Error(`Catalog fetch failed (${res.status})`);
        const data = (await res.json()) as CatalogSnapshot;
        return mergeIntoCachedSnapshot(data);
      })
      .catch((err) => {
        inflightPromise = null;
        throw err;
      });
  }
  return inflightPromise;
}

export function fetchCategoryCatalogSnapshot(category: PartCategory): Promise<CatalogSnapshot> {
  const cached = categoryCache.get(category);
  if (cached) return Promise.resolve(cached);

  let inflight = categoryInflight.get(category);
  if (!inflight) {
    inflight = fetch(`/api/parts?category=${encodeURIComponent(category)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Category catalog fetch failed (${res.status})`);
        const data = (await res.json()) as CatalogSnapshot;
        categoryCache.set(category, data);
        return data;
      })
      .catch((err) => {
        categoryInflight.delete(category);
        throw err;
      });
    categoryInflight.set(category, inflight);
  }
  return inflight;
}

export function useCatalog(
  initial?: CatalogSnapshot | null,
  extraIds?: readonly string[],
): {
  catalog: CatalogSnapshot | null;
  loading: boolean;
  error: string | null;
} {
  const extraKey = (extraIds ?? []).filter(Boolean).sort().join(",");
  const [catalog, setCatalog] = useState<CatalogSnapshot | null>(initial ?? cachedSnapshot);
  const [loading, setLoading] = useState<boolean>(!(initial ?? cachedSnapshot));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initial) {
      cachedSnapshot = initial;
      setCatalog(initial);
      setLoading(false);
      return;
    }
    const ids = extraKey ? extraKey.split(",") : [];
    const missing = ids.filter((id) => !cachedSnapshot?.parts.some((p) => p.id === id));
    if (cachedSnapshot && missing.length === 0) {
      setCatalog(cachedSnapshot);
      setLoading(false);
      return;
    }
    let cancelled = false;
    fetchCatalogSnapshot(ids)
      .then((snap) => {
        if (!cancelled) {
          setCatalog(snap);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load catalog");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initial, extraKey]);

  return { catalog, loading, error };
}

export function useCategoryCatalog(category: PartCategory): {
  categoryCatalog: CatalogSnapshot | null;
  loading: boolean;
  error: string | null;
} {
  const [categoryCatalog, setCategoryCatalog] = useState<CatalogSnapshot | null>(
    () => categoryCache.get(category) ?? null,
  );
  const [loading, setLoading] = useState<boolean>(() => !categoryCache.has(category));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const existing = categoryCache.get(category);
    if (existing) {
      setCategoryCatalog(existing);
      setLoading(false);
      return;
    }
    setLoading(true);
    let cancelled = false;
    fetchCategoryCatalogSnapshot(category)
      .then((snap) => {
        if (!cancelled) {
          setCategoryCatalog(snap);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load category catalog");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [category]);

  return { categoryCatalog, loading, error };
}
