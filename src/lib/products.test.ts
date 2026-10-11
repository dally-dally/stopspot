import { describe, expect, it } from "vitest";
import { formatDistance, formatDuration, primaryProduct, walkMinutes } from "./products";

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

describe("primaryProduct", () => {
  it("bevorzugt U-Bahn vor S-Bahn vor Bus", () => {
    expect(primaryProduct(["bus", "suburban", "subway"])).toBe("subway");
    expect(primaryProduct(["bus", "suburban"])).toBe("suburban");
    expect(primaryProduct([])).toBe("bus");
  });
});
