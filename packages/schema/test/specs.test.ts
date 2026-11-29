import { describe, expect, it } from "vitest";
import {
  CatalogPartSchema,
  getMissingPrimaryFields,
  getPrimaryFieldTotalCount,
  isPartCategory,
} from "../src/specs.ts";

describe("@rig/schema category specs & primary-field checks", () => {
  it("validates a sourced CPU and reports 0 missing primary fields", () => {
    const cpu = CatalogPartSchema.parse({
      id: "cpu-amd-r5-7600",
      shortId: 1,
      category: "cpu",
      brandId: "amd",
      name: "AMD Ryzen 5 7600",
      mpns: ["100100001015BOX"],
      specConfidence: "sourced",
      specSources: [
        {
          url: "https://www.amd.com/en/products/specifications/processors.html",
          kind: "manufacturer",
          retrievedAt: "2026-11-29",
        },
      ],
      specs: {
        socket: "AM5",
        family: "Ryzen 7000",
        cores: 6,
        threads: 12,
        boost_ghz: 5.1,
        tdp_w: 65,
        peak_w: 88,
        igpu: true,
        memory_types: ["DDR5"],
        max_memory_mt_s: { DDR5: 5200 },
        pcie_gen: 5,
        bundled_cooler: true,
        bundled_cooler_class_w: 65,
      },
    });
    expect(getMissingPrimaryFields(cpu)).toEqual([]);
    expect(getPrimaryFieldTotalCount(cpu)).toBe(5);
  });

  it("identifies missing primary fields on an unverified case", () => {
    const pcCase = CatalogPartSchema.parse({
      id: "case-test-unverified",
      shortId: 99,
      category: "case",
      brandId: "antesports",
      name: "Test Budget Case",
      mpns: ["TESTCASE99"],
      specConfidence: "unverified",
      specSources: [],
      specs: {
        mobo_form_factors: ["mATX"],
        psu_form_factors: ["ATX"],
        max_gpu_length_mm: null,
        max_gpu_length_front_rad_mm: null,
        max_gpu_slots: null,
        max_gpu_height_mm: null,
        max_cooler_height_mm: null,
        max_psu_length_mm: null,
        max_psu_length_with_cage_mm: null,
        radiator_support: { front: [240], top: [240], side: [], rear: [120] },
        bays_2_5: 2,
        bays_3_5: 1,
        included_fans: 2,
      },
    });
    expect(getMissingPrimaryFields(pcCase)).toEqual([
      "max_gpu_length_mm",
      "max_cooler_height_mm",
      "max_psu_length_mm",
    ]);
    expect(getPrimaryFieldTotalCount(pcCase)).toBe(6);
  });

  it("checks air vs aio cooler primary field conditionally", () => {
    const airCooler = CatalogPartSchema.parse({
      id: "cooler-air-missing-h",
      shortId: 100,
      category: "cpu_cooler",
      brandId: "deepcool",
      name: "Air Cooler Missing Height",
      specConfidence: "community",
      specs: {
        type: "air",
        sockets: ["AM5"],
        height_mm: null,
        radiator_mm: null,
        radiator_thickness_mm: null,
        fan_thickness_mm: null,
        max_ram_height_mm: null,
        rated_tdp_w: 180,
        fans: 1,
      },
    });
    expect(getMissingPrimaryFields(airCooler)).toEqual(["height_mm"]);

    const aioCooler = CatalogPartSchema.parse({
      id: "cooler-aio-missing-rad",
      shortId: 101,
      category: "cpu_cooler",
      brandId: "arctic",
      name: "AIO Missing Rad",
      specConfidence: "community",
      specs: {
        type: "aio",
        sockets: ["AM5"],
        height_mm: null,
        radiator_mm: null,
        radiator_thickness_mm: 38,
        fan_thickness_mm: 25,
        max_ram_height_mm: null,
        rated_tdp_w: 300,
        fans: 3,
      },
    });
    expect(getMissingPrimaryFields(aioCooler)).toEqual(["radiator_mm"]);
  });

  it("validates category guard", () => {
    expect(isPartCategory("gpu")).toBe(true);
    expect(isPartCategory("ups")).toBe(true);
    expect(isPartCategory("chair")).toBe(false);
  });
});
