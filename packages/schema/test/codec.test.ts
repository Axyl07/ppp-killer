import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type BuildV1,
  BuildV1Schema,
  createEmptyBuild,
  decodeBuildFromUrlParam,
  encodeBuildToUrlParam,
} from "../src/build.ts";
import type { PartCategory } from "../src/constants.ts";

const SAMPLE_PARTS: Array<{ id: string; shortId: number; category: PartCategory }> = [
  { id: "cpu-amd-r5-7600", shortId: 46, category: "cpu" },
  { id: "cooler-ak400", shortId: 87, category: "cpu_cooler" },
  { id: "mobo-b650m-pro", shortId: 128, category: "motherboard" },
  { id: "ram-32g-ddr5", shortId: 156, category: "memory" },
  { id: "ssd-sn580-1tb", shortId: 7, category: "storage" },
  { id: "ssd-kc3000-2tb", shortId: 8, category: "storage" },
  { id: "gpu-rtx-5070", shortId: 359, category: "gpu" },
  { id: "case-lancool-216", shortId: 398, category: "case" },
  { id: "psu-rm750e", shortId: 436, category: "psu" },
  { id: "ups-apc-1100va", shortId: 469, category: "ups" },
  { id: "mon-lg-27gp850", shortId: 511, category: "monitor" },
];

const idToShort = new Map(SAMPLE_PARTS.map((p) => [p.id, p.shortId]));
const shortToPart = new Map(
  SAMPLE_PARTS.map((p) => [p.shortId, { id: p.id, category: p.category }]),
);

describe("BuildV1 URL codec", () => {
  it("encodes and decodes a full build deterministically", () => {
    const build: BuildV1 = {
      v: 1,
      items: {
        cpu: "cpu-amd-r5-7600",
        cpu_cooler: "cooler-ak400",
        motherboard: "mobo-b650m-pro",
        memory: [{ id: "ram-32g-ddr5", qty: 2 }],
        storage: [
          { id: "ssd-sn580-1tb", qty: 1 },
          { id: "ssd-kc3000-2tb", qty: 1 },
        ],
        gpu: "gpu-rtx-5070",
        case: "case-lancool-216",
        psu: "psu-rm750e",
        ups: "ups-apc-1100va",
        monitor: [{ id: "mon-lg-27gp850", qty: 1 }],
      },
    };

    const encoded = encodeBuildToUrlParam(build, idToShort);
    expect(encoded).toBe("1.c-1a.k-2f.b-3k.m-4cx2.s-7,8.g-9z.x-b2.p-c4.u-d1.d-e7");

    const decoded = decodeBuildFromUrlParam(encoded, shortToPart);
    expect(decoded.droppedShortIds).toEqual([]);
    expect(decoded.build).toEqual(build);
    expect(BuildV1Schema.parse(decoded.build)).toEqual(build);
  });

  it("drops unknown or category-mismatched shortIds without crashing", () => {
    const decoded = decodeBuildFromUrlParam("1.c-1a.g-zzz.p-1a.m-zzz", shortToPart);
    expect(decoded.build.items.cpu).toBe("cpu-amd-r5-7600");
    expect(decoded.build.items.gpu).toBeUndefined();
    expect(decoded.build.items.psu).toBeUndefined();
    expect(decoded.build.items.memory).toEqual([]);
    const zzz = Number.parseInt("zzz", 36);
    expect(decoded.droppedShortIds).toEqual([zzz, 46, zzz]);
  });

  it("returns empty build on malformed or unsupported version params", () => {
    expect(decodeBuildFromUrlParam("", shortToPart).build).toEqual(createEmptyBuild());
    expect(decodeBuildFromUrlParam("2.c-1a", shortToPart).build).toEqual(createEmptyBuild());
    expect(decodeBuildFromUrlParam("not-valid", shortToPart).build).toEqual(createEmptyBuild());
  });

  it("satisfies round-trip property for arbitrary valid builds", () => {
    const opt = (id: string) => fc.option(fc.constant(id), { nil: undefined });
    const buildArb: fc.Arbitrary<BuildV1> = fc.record({
      v: fc.constant(1 as const),
      items: fc.record({
        cpu: opt("cpu-amd-r5-7600"),
        cpu_cooler: opt("cooler-ak400"),
        motherboard: opt("mobo-b650m-pro"),
        gpu: opt("gpu-rtx-5070"),
        case: opt("case-lancool-216"),
        psu: opt("psu-rm750e"),
        ups: opt("ups-apc-1100va"),
        memory: fc.array(
          fc.record({
            id: fc.constant("ram-32g-ddr5"),
            qty: fc.constantFrom(1 as const, 2 as const),
          }),
          { maxLength: 2 },
        ),
        storage: fc.array(
          fc.record({
            id: fc.constantFrom("ssd-sn580-1tb", "ssd-kc3000-2tb"),
            qty: fc.integer({ min: 1, max: 2 }),
          }),
          { maxLength: 3 },
        ),
        monitor: fc.array(fc.record({ id: fc.constant("mon-lg-27gp850"), qty: fc.constant(1) }), {
          maxLength: 2,
        }),
      }),
    });

    fc.assert(
      fc.property(buildArb, (build) => {
        const encoded = encodeBuildToUrlParam(build, idToShort);
        const { build: decoded, droppedShortIds } = decodeBuildFromUrlParam(encoded, shortToPart);
        expect(droppedShortIds).toEqual([]);
        expect(decoded).toEqual(build);
      }),
      { numRuns: 100, seed: 2026 },
    );
  });
});
