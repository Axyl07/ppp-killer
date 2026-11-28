import { describe, expect, it } from "vitest";
import { formatINR, formatINRCompact } from "../src/format.ts";

describe("formatINR", () => {
  it("formats Indian numbering across brackets", () => {
    expect(formatINR(0)).toBe("₹0");
    expect(formatINR(999)).toBe("₹999");
    expect(formatINR(1000)).toBe("₹1,000");
    expect(formatINR(12345)).toBe("₹12,345");
    expect(formatINR(114850)).toBe("₹1,14,850");
    expect(formatINR(1000000)).toBe("₹10,00,000");
    expect(formatINR(10000000)).toBe("₹1,00,00,000");
  });

  it("rounds decimals and preserves negative sign", () => {
    expect(formatINR(48999.4)).toBe("₹48,999");
    expect(formatINR(48999.6)).toBe("₹49,000");
    expect(formatINR(-50)).toBe("-₹50");
    expect(formatINR(-114850)).toBe("-₹1,14,850");
  });

  it("throws on non-finite numbers", () => {
    expect(() => formatINR(Number.NaN)).toThrow(RangeError);
    expect(() => formatINR(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("formatINRCompact", () => {
  it("formats thousands, lakhs, and crores cleanly", () => {
    expect(formatINRCompact(850)).toBe("₹850");
    expect(formatINRCompact(45000)).toBe("₹45k");
    expect(formatINRCompact(120000)).toBe("₹1.2L");
    expect(formatINRCompact(200000)).toBe("₹2L");
    expect(formatINRCompact(25000000)).toBe("₹2.5Cr");
    expect(formatINRCompact(-120000)).toBe("-₹1.2L");
  });

  it("throws on non-finite numbers", () => {
    expect(() => formatINRCompact(Number.NaN)).toThrow(RangeError);
  });
});
