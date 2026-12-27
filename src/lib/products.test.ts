import { describe, expect, it } from "vitest";
import {
  formatDistance,
  formatDuration,
  lineStyle,
  PRODUCT_META,
  primaryProduct,
  walkMinutes,
} from "./products";

describe("Formatierung", () => {
  it("formatiert Distanzen", () => {
    expect(formatDistance(999)).toBe("999 m");
    expect(formatDistance(1500)).toBe("1.5 km");
  });

  it("formatiert Dauern mit mindestens 1 Minute", () => {
    expect(formatDuration(10)).toBe("1 Min");
    expect(formatDuration(7 * 60)).toBe("7 Min");
    expect(formatDuration(75 * 60)).toBe("1 Std 15 Min");
  });

  it("schätzt Gehminuten mit 80 m/min", () => {
    expect(walkMinutes(0)).toBe(1);
    expect(walkMinutes(400)).toBe(5);
  });
});

describe("lineStyle", () => {
  it("nimmt für S- und U-Bahn die Linienfarbe, auf Gelb mit schwarzer Schrift", () => {
    expect(lineStyle("S7", "suburban")).toEqual({ backgroundColor: "#816da6", color: "#fff" });
    expect(lineStyle("U4", "subway")).toEqual({ backgroundColor: "#f0d722", color: "#000" });
  });

  it("nimmt schwarze Schrift, wo Weiß auf der Linienfarbe kaum lesbar ist", () => {
    for (const line of ["S46", "S47", "S5", "S8", "S85"]) {
      expect(lineStyle(line, "suburban").color).toBe("#000");
    }
    expect(lineStyle("U1", "subway").color).toBe("#000");
    expect(lineStyle("U7", "subway").color).toBe("#fff");
  });

  it("bleibt bei Ersatzbussen und unbekannten Linien bei der Farbe des Verkehrsmittels", () => {
    expect(lineStyle("U4", "bus")).toEqual({
      backgroundColor: PRODUCT_META.bus.color,
      color: "#fff",
    });
    expect(lineStyle("S99", "suburban").backgroundColor).toBe(PRODUCT_META.suburban.color);
  });
});

describe("primaryProduct", () => {
  it("bevorzugt U-Bahn vor S-Bahn vor Bus", () => {
    expect(primaryProduct(["bus", "suburban", "subway"])).toBe("subway");
    expect(primaryProduct(["bus", "suburban"])).toBe("suburban");
    expect(primaryProduct([])).toBe("bus");
  });
});
