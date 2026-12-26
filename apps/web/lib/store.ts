"use client";

import { type BuildV1, BuildV1Schema, createEmptyBuild, type PartCategory } from "@rig/schema";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SingleSlot = "cpu" | "cpu_cooler" | "motherboard" | "gpu" | "case" | "psu" | "ups";
export type MultiSlot = "memory" | "storage" | "monitor";

export interface BuildHistoryEntry {
  id: string;
  partId: string;
  category: PartCategory;
  removedAt: string;
  reason: "removed" | "replaced" | "cleared";
}

const MAX_HISTORY_ENTRIES = 30;

export const SINGLE_SLOTS_SET = new Set<string>([
  "cpu",
  "cpu_cooler",
  "motherboard",
  "gpu",
  "case",
  "psu",
  "ups",
]);

export function isSingleSlot(category: PartCategory): category is SingleSlot {
  return SINGLE_SLOTS_SET.has(category);
}

export function hasAnySelectedParts(build: BuildV1): boolean {
  const i = build.items;
  return Boolean(
    i.cpu ||
      i.cpu_cooler ||
      i.motherboard ||
      i.gpu ||
      i.case ||
      i.psu ||
      i.ups ||
      i.memory.length > 0 ||
      i.storage.length > 0 ||
      i.monitor.length > 0,
  );
}

function prependHistory(
  current: readonly BuildHistoryEntry[],
  additions: Array<{ partId: string; category: PartCategory; reason: BuildHistoryEntry["reason"] }>,
): BuildHistoryEntry[] {
  if (additions.length === 0) return [...current];
  const nowIso = new Date().toISOString();
  const next: BuildHistoryEntry[] = [
    ...additions.map((a, idx) => ({
      id: `${Date.now()}-${idx}-${a.partId}`,
      partId: a.partId,
      category: a.category,
      removedAt: nowIso,
      reason: a.reason,
    })),
    ...current,
  ];
  // Deduplicate keeping newest entry per (category, partId)
  const seen = new Set<string>();
  const deduped: BuildHistoryEntry[] = [];
  for (const item of next) {
    const key = `${item.category}:${item.partId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= MAX_HISTORY_ENTRIES) break;
  }
  return deduped;
}

interface BuildStoreState {
  build: BuildV1;
  history: BuildHistoryEntry[];
  hydrated: boolean;
  setHydrated: () => void;
  setBuildName: (name: string) => void;
  selectPart: (category: PartCategory, partId: string) => void;
  removeSinglePart: (slot: SingleSlot) => void;
  removeMultiPart: (slot: MultiSlot, partId: string) => void;
  setMultiQty: (slot: MultiSlot, partId: string, qty: number) => void;
  replaceBuild: (next: BuildV1) => void;
  clearBuild: () => void;
  restoreFromHistory: (entryId: string) => void;
  clearHistory: () => void;
}

export const useBuildStore = create<BuildStoreState>()(
  persist(
    (set, get) => ({
      build: createEmptyBuild(),
      history: [],
      hydrated: false,
      setHydrated: () => set({ hydrated: true }),
      setBuildName: (name) =>
        set((state) => {
          const trimmed = name.slice(0, 60);
          return {
            build:
              trimmed.length > 0
                ? { ...state.build, name: trimmed }
                : { ...state.build, name: undefined },
          };
        }),

      selectPart: (category, partId) =>
        set((state) => {
          const items = { ...state.build.items };
          const additions: Array<{
            partId: string;
            category: PartCategory;
            reason: BuildHistoryEntry["reason"];
          }> = [];

          if (isSingleSlot(category)) {
            const prev = items[category];
            if (prev && prev !== partId) {
              additions.push({ partId: prev, category, reason: "replaced" });
            }
            items[category] = partId;
          } else if (category === "memory") {
            const existing = items.memory.find((m) => m.id === partId);
            if (existing) {
              items.memory = items.memory.map((m) =>
                m.id === partId ? { ...m, qty: Math.min(2, m.qty + 1) as 1 | 2 } : m,
              );
            } else if (items.memory.length < 2) {
              items.memory = [...items.memory, { id: partId, qty: 1 }];
            } else {
              const evicted = items.memory[1];
              if (evicted && evicted.id !== partId) {
                additions.push({ partId: evicted.id, category: "memory", reason: "replaced" });
              }
              items.memory = [items.memory[0] ?? { id: partId, qty: 1 }, { id: partId, qty: 1 }];
            }
          } else if (category === "storage") {
            const totalQty = items.storage.reduce((s, x) => s + x.qty, 0);
            if (totalQty < 6) {
              const existing = items.storage.find((m) => m.id === partId);
              if (existing) {
                items.storage = items.storage.map((m) =>
                  m.id === partId ? { ...m, qty: m.qty + 1 } : m,
                );
              } else {
                items.storage = [...items.storage, { id: partId, qty: 1 }];
              }
            }
          } else if (category === "monitor") {
            const totalQty = items.monitor.reduce((s, x) => s + x.qty, 0);
            if (totalQty < 3) {
              const existing = items.monitor.find((m) => m.id === partId);
              if (existing) {
                items.monitor = items.monitor.map((m) =>
                  m.id === partId ? { ...m, qty: m.qty + 1 } : m,
                );
              } else {
                items.monitor = [...items.monitor, { id: partId, qty: 1 }];
              }
            }
          }

          return {
            build: { ...state.build, items },
            history: prependHistory(state.history, additions),
          };
        }),

      removeSinglePart: (slot) =>
        set((state) => {
          const items = { ...state.build.items };
          const prev = items[slot];
          delete items[slot];
          return {
            build: { ...state.build, items },
            history: prev
              ? prependHistory(state.history, [{ partId: prev, category: slot, reason: "removed" }])
              : state.history,
          };
        }),

      removeMultiPart: (slot, partId) =>
        set((state) => ({
          build: {
            ...state.build,
            items: {
              ...state.build.items,
              [slot]: state.build.items[slot].filter((entry) => entry.id !== partId),
            },
          },
          history: prependHistory(state.history, [{ partId, category: slot, reason: "removed" }]),
        })),

      setMultiQty: (slot, partId, qty) =>
        set((state) => {
          if (qty <= 0) {
            return {
              build: {
                ...state.build,
                items: {
                  ...state.build.items,
                  [slot]: state.build.items[slot].filter((e) => e.id !== partId),
                },
              },
              history: prependHistory(state.history, [
                { partId, category: slot, reason: "removed" },
              ]),
            };
          }
          if (slot === "memory") {
            const clamped = qty >= 2 ? 2 : 1;
            return {
              build: {
                ...state.build,
                items: {
                  ...state.build.items,
                  memory: state.build.items.memory.map((e) =>
                    e.id === partId ? { ...e, qty: clamped } : e,
                  ),
                },
              },
            };
          }
          const maxTotal = slot === "storage" ? 6 : 3;
          const otherTotal = state.build.items[slot]
            .filter((e) => e.id !== partId)
            .reduce((s, e) => s + e.qty, 0);
          const clamped = Math.max(1, Math.min(qty, maxTotal - otherTotal));
          return {
            build: {
              ...state.build,
              items: {
                ...state.build.items,
                [slot]: state.build.items[slot].map((e) =>
                  e.id === partId ? { ...e, qty: clamped } : e,
                ),
              },
            },
          };
        }),

      replaceBuild: (next) => set({ build: next }),

      clearBuild: () =>
        set((state) => {
          const it = state.build.items;
          const cleared: Array<{
            partId: string;
            category: PartCategory;
            reason: BuildHistoryEntry["reason"];
          }> = [];
          if (it.cpu) cleared.push({ partId: it.cpu, category: "cpu", reason: "cleared" });
          if (it.cpu_cooler)
            cleared.push({ partId: it.cpu_cooler, category: "cpu_cooler", reason: "cleared" });
          if (it.motherboard)
            cleared.push({ partId: it.motherboard, category: "motherboard", reason: "cleared" });
          for (const m of it.memory)
            cleared.push({ partId: m.id, category: "memory", reason: "cleared" });
          for (const s of it.storage)
            cleared.push({ partId: s.id, category: "storage", reason: "cleared" });
          if (it.gpu) cleared.push({ partId: it.gpu, category: "gpu", reason: "cleared" });
          if (it.case) cleared.push({ partId: it.case, category: "case", reason: "cleared" });
          if (it.psu) cleared.push({ partId: it.psu, category: "psu", reason: "cleared" });
          if (it.ups) cleared.push({ partId: it.ups, category: "ups", reason: "cleared" });
          for (const d of it.monitor)
            cleared.push({ partId: d.id, category: "monitor", reason: "cleared" });

          return {
            build: createEmptyBuild(),
            history: prependHistory(state.history, cleared),
          };
        }),

      restoreFromHistory: (entryId) => {
        const state = get();
        const entry = state.history.find((h) => h.id === entryId);
        if (!entry) return;
        state.selectPart(entry.category, entry.partId);
        set((s) => ({
          history: s.history.filter((h) => h.id !== entryId),
        }));
      },

      clearHistory: () => set({ history: [] }),
    }),
    {
      name: "rig:build:v1",
      version: 1,
      partialize: (state) => ({ build: state.build, history: state.history }),
      migrate: (persisted: unknown) => {
        if (persisted && typeof persisted === "object" && "build" in persisted) {
          const obj = persisted as { build: unknown; history?: unknown };
          const parsed = BuildV1Schema.safeParse(obj.build);
          const safeHistory = Array.isArray(obj.history)
            ? (obj.history as BuildHistoryEntry[]).slice(0, MAX_HISTORY_ENTRIES)
            : [];
          if (parsed.success) {
            return { build: parsed.data, history: safeHistory };
          }
        }
        return { build: createEmptyBuild(), history: [] };
      },
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
      },
    },
  ),
);
