import { describe, expect, it } from "vitest";
import {
  formatDistance,
  formatDuration,
  lineStyle,
  PRODUCT_META,
  primaryProduct,
  walkMinutes,
} from "./products";

describe("formatting", () => {
  it("formats distances", () => {
    expect(formatDistance(999)).toBe("999 m");
    expect(formatDistance(1500)).toBe("1.5 km");
  });

  it("formats durations with a minimum of 1 minute", () => {
    expect(formatDuration(10)).toBe("1 Min");
    expect(formatDuration(7 * 60)).toBe("7 Min");
    expect(formatDuration(75 * 60)).toBe("1 Std 15 Min");
  });

  it("estimates walking minutes at 80 m/min", () => {
    expect(walkMinutes(0)).toBe(1);
    expect(walkMinutes(400)).toBe(5);
  });
});

describe("lineStyle", () => {
  it("uses the line color for S- and U-Bahn, with black text on yellow", () => {
    expect(lineStyle("S7", "suburban")).toEqual({ backgroundColor: "#816da6", color: "#fff" });
    expect(lineStyle("U4", "subway")).toEqual({ backgroundColor: "#f0d722", color: "#000" });
  });

  it("uses black text where white is hard to read on the line color", () => {
    for (const line of ["S46", "S47", "S5", "S8", "S85"]) {
      expect(lineStyle(line, "suburban").color).toBe("#000");
    }
    expect(lineStyle("U1", "subway").color).toBe("#000");
    expect(lineStyle("U7", "subway").color).toBe("#fff");
  });

  it("keeps the product color for replacement buses and unknown lines", () => {
    expect(lineStyle("U4", "bus")).toEqual({
      backgroundColor: PRODUCT_META.bus.color,
      color: "#fff",
    });
    expect(lineStyle("S99", "suburban").backgroundColor).toBe(PRODUCT_META.suburban.color);
  });
});

describe("primaryProduct", () => {
  it("prefers U-Bahn over S-Bahn over bus", () => {
    expect(primaryProduct(["bus", "suburban", "subway"])).toBe("subway");
    expect(primaryProduct(["bus", "suburban"])).toBe("suburban");
    expect(primaryProduct([])).toBe("bus");
  });
});
