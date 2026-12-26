import { z } from "zod";
import { CATEGORY_SLOT_CODES, type PartCategory, SLOT_CODE_TO_CATEGORY } from "./constants.ts";

export const PartIdSchema = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[a-z0-9_-]+$/);

export const MemoryItemSchema = z.object({
  id: PartIdSchema,
  qty: z.union([z.literal(1), z.literal(2)]),
});

export const StorageItemSchema = z.object({
  id: PartIdSchema,
  qty: z.number().int().min(1).max(6),
});

export const MonitorItemSchema = z.object({
  id: PartIdSchema,
  qty: z.number().int().min(1).max(3),
});

export const BuildV1Schema = z.object({
  v: z.literal(1),
  name: z.string().trim().max(60).optional(),
  items: z.object({
    cpu: PartIdSchema.optional(),
    cpu_cooler: PartIdSchema.optional(),
    motherboard: PartIdSchema.optional(),
    gpu: PartIdSchema.optional(),
    case: PartIdSchema.optional(),
    psu: PartIdSchema.optional(),
    ups: PartIdSchema.optional(),
    memory: z.array(MemoryItemSchema).max(2),
    storage: z
      .array(StorageItemSchema)
      .max(6)
      .refine((arr) => arr.reduce((sum, item) => sum + item.qty, 0) <= 6, {
        message: "Total storage drive quantity cannot exceed 6",
      }),
    monitor: z
      .array(MonitorItemSchema)
      .max(3)
      .refine((arr) => arr.reduce((sum, item) => sum + item.qty, 0) <= 3, {
        message: "Total monitor quantity cannot exceed 3",
      }),
  }),
});

export type BuildV1 = z.infer<typeof BuildV1Schema>;

type SingleSlot = "cpu" | "cpu_cooler" | "motherboard" | "gpu" | "case" | "psu" | "ups";
const SINGLE_SLOTS: readonly SingleSlot[] = [
  "cpu",
  "cpu_cooler",
  "motherboard",
  "gpu",
  "case",
  "psu",
  "ups",
];

export function createEmptyBuild(name?: string): BuildV1 {
  return {
    v: 1,
    ...(name ? { name } : {}),
    items: {
      memory: [],
      storage: [],
      monitor: [],
    },
  };
}

function encodeShortRef(shortId: number, qty = 1): string {
  const base = shortId.toString(36);
  return qty > 1 ? `${base}x${qty}` : base;
}

/**
 * Encodes a BuildV1 into the compact `/build?l=` token string:
 * "1.c-1a.k-2f.b-3k.m-4cx2.s-7,8.g-9z.x-b2.p-c4.u-d1.d-e7"
 */
export function encodeBuildToUrlParam(
  build: BuildV1,
  idToShortId: ReadonlyMap<string, number>,
): string {
  const segments: string[] = ["1"];

  const pushSingle = (slot: SingleSlot) => {
    const id = build.items[slot];
    if (!id) return;
    const shortId = idToShortId.get(id);
    if (shortId === undefined) return;
    segments.push(`${CATEGORY_SLOT_CODES[slot]}-${encodeShortRef(shortId)}`);
  };

  const pushMulti = (slot: "memory" | "storage" | "monitor") => {
    const entries = build.items[slot];
    if (entries.length === 0) return;
    const encoded = entries
      .map((entry) => {
        const shortId = idToShortId.get(entry.id);
        return shortId === undefined ? null : encodeShortRef(shortId, entry.qty);
      })
      .filter((v): v is string => v !== null);
    if (encoded.length > 0) {
      segments.push(`${CATEGORY_SLOT_CODES[slot]}-${encoded.join(",")}`);
    }
  };

  pushSingle("cpu");
  pushSingle("cpu_cooler");
  pushSingle("motherboard");
  pushMulti("memory");
  pushMulti("storage");
  pushSingle("gpu");
  pushSingle("case");
  pushSingle("psu");
  pushSingle("ups");
  pushMulti("monitor");

  return segments.join(".");
}

export interface DecodeBuildResult {
  build: BuildV1;
  droppedShortIds: number[];
}

/**
 * Decodes `/build?l=...` back into a BuildV1.
 * Unknown or mismatched shortIds are dropped and reported in `droppedShortIds`, never throwing.
 */
export function decodeBuildFromUrlParam(
  param: string,
  shortIdToPart: ReadonlyMap<number, { id: string; category: PartCategory }>,
): DecodeBuildResult {
  const build = createEmptyBuild();
  const droppedShortIds: number[] = [];

  if (!param || typeof param !== "string") {
    return { build, droppedShortIds };
  }

  const segments = param.trim().split(".");
  if (segments[0] !== "1") {
    return { build, droppedShortIds };
  }

  let storageTotal = 0;
  let monitorTotal = 0;

  for (const segment of segments.slice(1)) {
    const dashIdx = segment.indexOf("-");
    if (dashIdx !== 1) continue;

    const code = segment.slice(0, 1);
    const category = SLOT_CODE_TO_CATEGORY[code];
    if (!category) continue;

    const isSingleSlot = (SINGLE_SLOTS as readonly string[]).includes(category);
    const rawRefs = segment.slice(2).split(",").filter(Boolean);
    for (const rawRef of rawRefs) {
      let shortId: number | null = null;
      let qty = 1;

      const fullId = /^[0-9a-z]+$/i.test(rawRef) ? Number.parseInt(rawRef, 36) : Number.NaN;
      const fullPart = Number.isSafeInteger(fullId) ? shortIdToPart.get(fullId) : undefined;

      if (isSingleSlot || (fullPart && fullPart.category === category)) {
        if (!Number.isSafeInteger(fullId) || fullId < 0) continue;
        shortId = fullId;
        qty = 1;
      } else {
        const qtyMatch = /^([0-9a-z]+)x([2-9]\d*)$/i.exec(rawRef);
        if (qtyMatch?.[1] && qtyMatch[2]) {
          shortId = Number.parseInt(qtyMatch[1], 36);
          qty = Number.parseInt(qtyMatch[2], 10);
        } else if (Number.isSafeInteger(fullId) && fullId >= 0) {
          shortId = fullId;
          qty = 1;
        }
      }

      if (shortId === null || !Number.isSafeInteger(shortId) || shortId < 0) continue;

      const part = shortIdToPart.get(shortId);
      if (!part || part.category !== category) {
        droppedShortIds.push(shortId);
        continue;
      }

      if (isSingleSlot) {
        build.items[category as SingleSlot] = part.id;
      } else if (category === "memory") {
        if (build.items.memory.length < 2) {
          build.items.memory.push({ id: part.id, qty: qty >= 2 ? 2 : 1 });
        }
      } else if (category === "storage") {
        const clamped = Math.min(qty, 6 - storageTotal);
        if (clamped > 0 && build.items.storage.length < 6) {
          build.items.storage.push({ id: part.id, qty: clamped });
          storageTotal += clamped;
        }
      } else if (category === "monitor") {
        const clamped = Math.min(qty, 3 - monitorTotal);
        if (clamped > 0 && build.items.monitor.length < 3) {
          build.items.monitor.push({ id: part.id, qty: clamped });
          monitorTotal += clamped;
        }
      }
    }
  }

  return { build, droppedShortIds };
}
