"use client";

import { type BuildV1, BuildV1Schema, createEmptyBuild, type PartCategory } from "@rig/schema";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SingleSlot = "cpu" | "cpu_cooler" | "motherboard" | "gpu" | "case" | "psu" | "ups";
export type MultiSlot = "memory" | "storage" | "monitor";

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

interface BuildStoreState {
  build: BuildV1;
  hydrated: boolean;
  setHydrated: () => void;
  setBuildName: (name: string) => void;
  selectPart: (category: PartCategory, partId: string) => void;
  removeSinglePart: (slot: SingleSlot) => void;
  removeMultiPart: (slot: MultiSlot, partId: string) => void;
  setMultiQty: (slot: MultiSlot, partId: string, qty: number) => void;
  replaceBuild: (next: BuildV1) => void;
  clearBuild: () => void;
}

export const useBuildStore = create<BuildStoreState>()(
  persist(
    (set) => ({
      build: createEmptyBuild(),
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
          if (isSingleSlot(category)) {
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
          return { build: { ...state.build, items } };
        }),

      removeSinglePart: (slot) =>
        set((state) => {
          const items = { ...state.build.items };
          delete items[slot];
          return { build: { ...state.build, items } };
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
      clearBuild: () => set({ build: createEmptyBuild() }),
    }),
    {
      name: "rig:build:v1",
      version: 1,
      partialize: (state) => ({ build: state.build }),
      migrate: (persisted: unknown) => {
        if (persisted && typeof persisted === "object" && "build" in persisted) {
          const parsed = BuildV1Schema.safeParse((persisted as { build: unknown }).build);
          if (parsed.success) {
            return { build: parsed.data };
          }
        }
        return { build: createEmptyBuild() };
      },
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
      },
    },
  ),
);
