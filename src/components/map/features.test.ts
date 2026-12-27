import { describe, expect, it } from "vitest";
import type { Trip, TripStop } from "../../lib/types";
import { lineFeatures } from "./features";

const stop = (name: string, lon: number, pathIndex: number): TripStop => ({
  id: name,
  name,
  lat: 52.5,
  lon,
  when: null,
  departure: null,
  plannedDeparture: null,
  cancelled: false,
  pathIndex,
});

const trip: Trip = {
  stops: [stop("S Anfang", 13.1, 0), stop("U Mitte (Berlin)", 13.3, 2), stop("Ende", 13.4, 3)],
  path: [
    [13.1, 52.5],
    [13.2, 52.5],
    [13.3, 52.5],
    [13.4, 52.5],
  ],
  cancelled: false,
};

const features = (boarding: number) => lineFeatures({ trip, boarding, color: "#123456" });

describe("lineFeatures", () => {
  it("is empty until the trip is loaded", () => {
    const { path, stops } = lineFeatures({ trip: null, boarding: 0, color: "#123456" });
    expect(path.features).toEqual([]);
    expect(stops.features).toEqual([]);
  });

  it("splits the course at the boarding stop, which belongs to both parts", () => {
    const [before, after] = features(1).path.features;
    expect(before.properties).toEqual({ color: "#123456", passed: true });
    expect(before.geometry).toMatchObject({ coordinates: trip.path.slice(0, 3) });
    expect(after.properties).toEqual({ color: "#123456", passed: false });
    expect(after.geometry).toMatchObject({ coordinates: trip.path.slice(2) });
  });

  it("has only one part when boarding at either end", () => {
    expect(features(0).path.features.map((f) => f.properties?.passed)).toEqual([false]);
    expect(features(2).path.features.map((f) => f.properties?.passed)).toEqual([true]);
  });

  it("marks the boarding stop and the stops before it", () => {
    expect(features(1).stops.features.map((f) => f.properties)).toMatchObject([
      { name: "Anfang", passed: true, here: false, sort: 1 },
      { name: "Mitte", passed: false, here: true, sort: 0 },
      { name: "Ende", passed: false, here: false, sort: 1 },
    ]);
  });
});
