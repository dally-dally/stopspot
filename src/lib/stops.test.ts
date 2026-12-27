import { describe, expect, it } from "vitest";
import { classifyOsm, mergeStopsByName, parseBvgStops } from "./stops";
import type { Stop } from "./types";

describe("classifyOsm", () => {
  it("recognizes S+U stations by name", () => {
    expect(classifyOsm({ name: "S+U Alexanderplatz" }).sort()).toEqual(["suburban", "subway"]);
  });

  it("recognizes bus and tram stops by tags", () => {
    expect(classifyOsm({ name: "Hackescher Markt", highway: "bus_stop" })).toEqual(["bus"]);
    expect(classifyOsm({ name: "Hackescher Markt", railway: "tram_stop" })).toEqual(["tram"]);
  });

  it("classifies unknown stations as regional", () => {
    expect(classifyOsm({ name: "Irgendwo", railway: "station" })).toEqual(["regional"]);
  });
});

const stop = (id: string, name: string, lat: number, lon: number, extra: Partial<Stop> = {}): Stop => ({
  id,
  name,
  lat,
  lon,
  distance: 0,
  products: ["bus"],
  lines: [],
  ...extra,
});

describe("mergeStopsByName", () => {
  it("merges nearby nodes of the same name, incl. S/U prefix", () => {
    const merged = mergeStopsByName([
      stop("1", "U Mehringdamm", 52.4935, 13.3881, { distance: 100, products: ["subway"] }),
      stop("2", "Mehringdamm", 52.4937, 13.3884, { distance: 120, lines: ["M19"] }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe("1");
    expect(merged[0].products).toEqual(["subway", "bus"]);
    expect(merged[0].lines).toEqual(["M19"]);
  });

  it("keeps distant stops of the same name separate", () => {
    const merged = mergeStopsByName([
      stop("1", "Hauptstraße", 52.48, 13.35, { distance: 500 }),
      stop("2", "Hauptstraße", 52.5, 13.35, { distance: 2500 }),
    ]);
    expect(merged.map((s) => s.id)).toEqual(["1", "2"]);
  });

  it("does not modify the input", () => {
    const input = [
      stop("1", "A", 52.5, 13.4, { products: ["bus"] }),
      stop("2", "A", 52.5, 13.4, { products: ["tram"] }),
    ];
    mergeStopsByName(input);
    expect(input[0].products).toEqual(["bus"]);
  });
});

describe("parseBvgStops", () => {
  it("only accepts stops with coordinates and products", () => {
    const stops = parseBvgStops({ lat: 52.5, lon: 13.4 }, [
      {
        type: "stop",
        id: "900100003",
        name: "S+U Alexanderplatz Bhf (Berlin)",
        distance: 120,
        location: { latitude: 52.521, longitude: 13.411 },
        products: { suburban: true, subway: true, bus: false },
        lines: [{ name: "U2" }, { name: "U2" }, { name: "S5 " }],
      },
      { type: "stop", id: "x", name: "Ohne Produkte", location: { latitude: 52.5, longitude: 13.4 } },
      { type: "location", id: "y", name: "Adresse", location: { latitude: 52.5, longitude: 13.4 } },
    ]);
    expect(stops).toEqual([
      {
        id: "900100003",
        name: "S+U Alexanderplatz Bhf",
        lat: 52.521,
        lon: 13.411,
        distance: 120,
        products: ["suburban", "subway"],
        lines: ["U2", "S5"],
      },
    ]);
  });
});
