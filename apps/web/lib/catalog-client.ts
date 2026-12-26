"use client";

import type { PartCategory } from "@rig/schema";
import { useEffect, useState } from "react";
import type { CatalogSnapshot } from "./catalog-types";

const SESSION_TTL_MS = 10 * 60 * 1000;
const SESSION_PREFIX = "rig:catcache:v1:";

let cachedSnapshot: CatalogSnapshot | null = null;
let inflightPromise: Promise<CatalogSnapshot> | null = null;

const categoryCache = new Map<PartCategory, CatalogSnapshot>();
const categoryInflight = new Map<PartCategory, Promise<CatalogSnapshot>>();
let prefetchQueueRunning = false;
const prefetchQueue: PartCategory[] = [];

function readSessionCategory(category: PartCategory): CatalogSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(`${SESSION_PREFIX}${category}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; data: CatalogSnapshot };
    if (Date.now() - parsed.savedAt > SESSION_TTL_MS) {
      sessionStorage.removeItem(`${SESSION_PREFIX}${category}`);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeSessionCategory(category: PartCategory, data: CatalogSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(
      `${SESSION_PREFIX}${category}`,
      JSON.stringify({ savedAt: Date.now(), data }),
    );
  } catch {
    // Ignore sessionStorage quota limits
  }
}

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

export function getCachedCategorySnapshot(category: PartCategory): CatalogSnapshot | null {
  const mem = categoryCache.get(category);
  if (mem) return mem;
  const fromSession = readSessionCategory(category);
  if (fromSession) {
    categoryCache.set(category, fromSession);
    mergeIntoCachedSnapshot(fromSession);
    return fromSession;
  }
  return null;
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
  const cached = getCachedCategorySnapshot(category);
  if (cached) return Promise.resolve(cached);

  let inflight = categoryInflight.get(category);
  if (!inflight) {
    inflight = fetch(`/api/parts?category=${encodeURIComponent(category)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Category catalog fetch failed (${res.status})`);
        const data = (await res.json()) as CatalogSnapshot;
        categoryCache.set(category, data);
        writeSessionCategory(category, data);
        mergeIntoCachedSnapshot(data);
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

/**
 * Immediately prefetches a single category catalog into memory + sessionStorage
 * (ideal for hover/focus on "+ Choose <Category>" links).
 */
export function prefetchCategoryCatalog(category: PartCategory): void {
  if (getCachedCategorySnapshot(category) || categoryInflight.has(category)) return;
  void fetchCategoryCatalogSnapshot(category).catch(() => {});
}

function drainPrefetchQueue(): void {
  if (prefetchQueueRunning || prefetchQueue.length === 0) return;
  prefetchQueueRunning = true;

  const pump = async () => {
    while (prefetchQueue.length > 0) {
      const batch = prefetchQueue.splice(0, 2);
      await Promise.allSettled(
        batch.map((cat) =>
          getCachedCategorySnapshot(cat) ? Promise.resolve() : fetchCategoryCatalogSnapshot(cat),
        ),
      );
    }
    prefetchQueueRunning = false;
  };

  if (typeof window !== "undefined" && "requestIdleCallback" in window) {
    (
      window as Window & {
        requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => void;
      }
    ).requestIdleCallback(
      () => {
        void pump();
      },
      { timeout: 1500 },
    );
  } else {
    setTimeout(() => {
      void pump();
    }, 120);
  }
}

/**
 * Silently prefetches prioritized categories in the background so navigating from /build
 * to /parts/[category] renders instantaneously with zero loading wait.
 */
export function prefetchBuildCategories(categories: readonly PartCategory[]): void {
  for (const cat of categories) {
    if (getCachedCategorySnapshot(cat) || categoryInflight.has(cat)) continue;
    if (!prefetchQueue.includes(cat)) {
      prefetchQueue.push(cat);
    }
  }
  drainPrefetchQueue();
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
  const [categoryCatalog, setCategoryCatalog] = useState<CatalogSnapshot | null>(() =>
    getCachedCategorySnapshot(category),
  );
  const [loading, setLoading] = useState<boolean>(() => !getCachedCategorySnapshot(category));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const existing = getCachedCategorySnapshot(category);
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
