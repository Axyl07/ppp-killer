"use client";

import { useEffect, useState } from "react";
import type { CatalogSnapshot } from "./catalog-types";

let cachedSnapshot: CatalogSnapshot | null = null;
let inflightPromise: Promise<CatalogSnapshot> | null = null;

export function fetchCatalogSnapshot(): Promise<CatalogSnapshot> {
  if (cachedSnapshot) return Promise.resolve(cachedSnapshot);
  if (!inflightPromise) {
    inflightPromise = fetch("/api/catalog")
      .then(async (res) => {
        if (!res.ok) throw new Error(`Catalog fetch failed (${res.status})`);
        const data = (await res.json()) as CatalogSnapshot;
        cachedSnapshot = data;
        return data;
      })
      .catch((err) => {
        inflightPromise = null;
        throw err;
      });
  }
  return inflightPromise;
}

export function useCatalog(initial?: CatalogSnapshot | null): {
  catalog: CatalogSnapshot | null;
  loading: boolean;
  error: string | null;
} {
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
    if (cachedSnapshot) {
      setCatalog(cachedSnapshot);
      setLoading(false);
      return;
    }
    let cancelled = false;
    fetchCatalogSnapshot()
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
  }, [initial]);

  return { catalog, loading, error };
}
