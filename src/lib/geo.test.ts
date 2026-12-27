import { describe, expect, it } from "vitest";
import { haversine } from "./geo";

describe("haversine", () => {
  it("is 0 for the same point", () => {
    expect(haversine({ lat: 52.52, lon: 13.4 }, { lat: 52.52, lon: 13.4 })).toBe(0);
  });

  it("measures Alexanderplatz → Brandenburger Tor (~2.3 km)", () => {
    const d = haversine({ lat: 52.5219, lon: 13.4132 }, { lat: 52.5163, lon: 13.3777 });
    expect(d).toBeGreaterThan(2300);
    expect(d).toBeLessThan(2500);
  });
});
