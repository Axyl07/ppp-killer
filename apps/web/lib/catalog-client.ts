"use client";

import type { PartCategory } from "@rig/schema";
import { useEffect, useState } from "react";
import type { CatalogSnapshot } from "./catalog-types";
import { decodeCompactCatalog, isCompactCatalogPayload } from "./compact-catalog";

const IDB_NAME = "rigcraft-catalog-v2";
const IDB_STORE = "categories";
const IDB_TTL_MS = 30 * 60 * 1000;

let cachedSnapshot: CatalogSnapshot | null = null;
let inflightPromise: Promise<CatalogSnapshot> | null = null;

const categoryCache = new Map<PartCategory, CatalogSnapshot>();
const categoryInflight = new Map<PartCategory, Promise<CatalogSnapshot>>();
let prefetchQueueRunning = false;
const prefetchQueue: PartCategory[] = [];

let idbOpenPromise: Promise<IDBDatabase | null> | null = null;

function openCatalogIdb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  if (!idbOpenPromise) {
    idbOpenPromise = new Promise((resolve) => {
      try {
        const req = window.indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return idbOpenPromise;
}

async function readIdbCategory(category: PartCategory): Promise<CatalogSnapshot | null> {
  try {
    const db = await openCatalogIdb();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(category);
      req.onsuccess = () => {
        const rec = req.result as { savedAt: number; payload: unknown } | undefined;
        if (!rec || Date.now() - rec.savedAt > IDB_TTL_MS) {
          resolve(null);
          return;
        }
        const snap = isCompactCatalogPayload(rec.payload)
          ? decodeCompactCatalog(rec.payload)
          : (rec.payload as CatalogSnapshot);
        resolve(snap);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

function writeIdbCategory(category: PartCategory, payload: unknown): void {
  void openCatalogIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put({ savedAt: Date.now(), payload }, category);
    } catch {
      // Ignore quota / private-browsing storage errors
    }
  });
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
  return categoryCache.get(category) ?? null;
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

export function fetchCategoryCatalogSnapshot(
  category: PartCategory,
  lowPriority = false,
): Promise<CatalogSnapshot> {
  const cached = categoryCache.get(category);
  if (cached) return Promise.resolve(cached);

  let inflight = categoryInflight.get(category);
  if (!inflight) {
    inflight = (async () => {
      // 1) Try local IndexedDB cache first (~2-5 ms, zero network transfer, >100 MB quota)
      const fromIdb = await readIdbCategory(category);
      if (fromIdb) {
        categoryCache.set(category, fromIdb);
        mergeIntoCachedSnapshot(fromIdb);
        return fromIdb;
      }

      // 2) Fetch compact wire payload (~50-58% smaller over the wire!)
      const res = await fetch(
        `/api/parts?category=${encodeURIComponent(category)}&compact=1`,
        lowPriority ? ({ priority: "low" } as RequestInit) : undefined,
      );
      if (!res.ok) throw new Error(`Category catalog fetch failed (${res.status})`);
      const raw: unknown = await res.json();
      const data = isCompactCatalogPayload(raw)
        ? decodeCompactCatalog(raw)
        : (raw as CatalogSnapshot);
      categoryCache.set(category, data);
      writeIdbCategory(category, raw);
      mergeIntoCachedSnapshot(data);
      return data;
    })().catch((err) => {
      categoryInflight.delete(category);
      throw err;
    });
    categoryInflight.set(category, inflight);
  }
  return inflight;
}

/**
 * Immediately prefetches a single category catalog into RAM + IndexedDB
 * (ideal for hover/focus on "+ Add <Category>" links).
 */
export function prefetchCategoryCatalog(category: PartCategory): void {
  if (categoryCache.has(category) || categoryInflight.has(category)) return;
  void fetchCategoryCatalogSnapshot(category).catch(() => {});
}

function drainPrefetchQueue(): void {
  if (prefetchQueueRunning || prefetchQueue.length === 0) return;
  prefetchQueueRunning = true;

  const pump = async () => {
    while (prefetchQueue.length > 0) {
      const cat = prefetchQueue.shift();
      if (!cat || categoryCache.has(cat)) continue;
      await fetchCategoryCatalogSnapshot(cat, true).catch(() => {});
      await new Promise((r) => setTimeout(r, 150));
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
      { timeout: 2500 },
    );
  } else {
    setTimeout(() => {
      void pump();
    }, 800);
  }
}

/**
 * Silently prefetches prioritized categories in the background into RAM + IndexedDB
 * so navigating from /build to /parts/[category] renders instantaneously with zero loading wait.
 */
export function prefetchBuildCategories(categories: readonly PartCategory[]): void {
  for (const cat of categories) {
    if (categoryCache.has(cat) || categoryInflight.has(cat)) continue;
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
