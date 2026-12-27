import { describe, expect, it } from "vitest";
import { nearbyVbbStops, type VbbStopRow } from "./vbbStops";

const rows: VbbStopRow[] = [
  ["900017101", "U Mehringdamm", 52.49357, 13.38814, "UB", "U6|U7|M19|248"],
  ["900016101", "U Gneisenaustr.", 52.49125, 13.39538, "UB", "U7|N7"],
  ["900100003", "S+U Alexanderplatz Bhf", 52.52151, 13.41127, "USB", "U2|U5"],
  ["900000001", "Ohne Linien", 52.4955, 13.3889, "", ""],
];
const bergmannstr5 = { lat: 52.4895356, lon: 13.3888764 };

describe("nearbyVbbStops", () => {
  it("returns stops within the radius, sorted by distance and decoded", () => {
    const stops = nearbyVbbStops(rows, bergmannstr5, 800, 40);
    expect(stops.map((s) => s.name)).toEqual(["U Mehringdamm", "U Gneisenaustr.", "Ohne Linien"]);
    expect(stops[0]).toMatchObject({
      id: "900017101",
      products: ["subway", "bus"],
      lines: ["U6", "U7", "M19", "248"],
    });
    expect(stops[2].lines).toEqual([]);
  });

  it("limits the number of results", () => {
    expect(nearbyVbbStops(rows, bergmannstr5, 10_000, 2)).toHaveLength(2);
  });
});
