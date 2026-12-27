import { afterEach, describe, expect, it, vi } from "vitest";
import { bvgCoolingDown } from "./bvgStatus";
import { parseDepartures } from "./departures";
import { boardingIndex, boardingStatus, getTrip, parseTrip, type ApiTrip } from "./trip";

const at = (minute: number) => `2026-12-27T22:${String(minute).padStart(2, "0")}:00+01:00`;

const stopover = (id: string, lon: number, minute: number) => ({
  stop: { id, name: `Stop ${id}`, location: { latitude: 52.5, longitude: lon } },
  plannedDeparture: at(minute),
});
const point = (lon: number, id?: string) => ({
  properties: id ? { id } : {},
  geometry: { coordinates: [lon, 52.5] },
});

// A loop that starts and ends at "a"
const loop: ApiTrip = {
  stopovers: [stopover("a", 13.4, 0), stopover("b", 13.5, 5), stopover("a", 13.4, 10)],
  polyline: {
    features: [point(13.4, "a"), point(13.45), point(13.5, "b"), point(13.45), point(13.4, "a")],
  },
};

describe("parseTrip", () => {
  it("reads stops and course, in the wrapped format too", () => {
    const trip = parseTrip({ trip: loop });
    expect(trip.path).toHaveLength(5);
    expect(trip.stops.map((s) => s.pathIndex)).toEqual([0, 2, 4]);
    expect(trip.stops[1]).toMatchObject({ id: "b", when: at(5), cancelled: false });
  });

  it("connects the stops if there is no course", () => {
    const trip = parseTrip({ stopovers: loop.stopovers });
    expect(trip.path).toEqual([
      [13.4, 52.5],
      [13.5, 52.5],
      [13.4, 52.5],
    ]);
    expect(trip.stops.map((s) => s.pathIndex)).toEqual([0, 1, 2]);
  });
});

describe("boardingIndex", () => {
  const { stops } = parseTrip(loop);
  const near = { lat: 52.5, lon: 13.49 };

  it("tells apart two visits of the same stop by the planned time", () => {
    expect(boardingIndex(stops, "a", at(10), near)).toBe(2);
    expect(boardingIndex(stops, "a", at(0), near)).toBe(0);
  });

  it("falls back to the ID, then to the closest stop", () => {
    expect(boardingIndex(stops, "b", null, near)).toBe(1);
    expect(boardingIndex(stops, "unknown", null, near)).toBe(1);
  });
});

describe("boardingStatus", () => {
  const departure = { when: at(6), plannedWhen: at(5), cancelled: false };
  const tripWith = (boarding: object, trip: object = {}) =>
    parseTrip({
      ...loop,
      ...trip,
      stopovers: [stopover("a", 13.4, 0), { ...stopover("b", 13.5, 5), ...boarding }],
    });

  it("uses the departure until the trip is loaded", () => {
    expect(boardingStatus(departure, null, 0)).toEqual({ when: at(6), cancelled: false });
  });

  it("follows the refreshed trip, for the departure and not the arrival", () => {
    const trip = tripWith({ arrival: at(8), departure: at(9) });
    expect(boardingStatus(departure, trip, 1)).toEqual({ when: at(9), cancelled: false });
  });

  it("notices a cancellation of the stop or the whole trip", () => {
    const cancelled = { when: at(5), cancelled: true };
    const stop = tripWith({ departure: null, cancelled: true });
    expect(boardingStatus(departure, stop, 1)).toEqual(cancelled);
    expect(boardingStatus(departure, tripWith({}, { cancelled: true }), 1)).toEqual(cancelled);
  });

  it("does not report a trip as cancelled that only starts here", () => {
    const trip = tripWith({ arrival: null, departure: at(5), cancelled: true });
    expect(boardingStatus(departure, trip, 1).cancelled).toBe(false);
  });
});

describe("getTrip", () => {
  const ref = { id: "1|2", host: "bvg", boardingId: null } as const;
  const respond = (response: Response) => {
    const fetch = vi.fn<(url: string) => Promise<Response>>(async () => response);
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  afterEach(() => vi.unstubAllGlobals());

  it("asks the instance that listed the departure", async () => {
    const fetch = respond(new Response(JSON.stringify({ trip: loop })));
    expect((await getTrip({ ...ref, host: "vbb" })).stops).toHaveLength(3);
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0][0]).toMatch(/^https:\/\/v6\.vbb\.transport\.rest\/trips\/1%7C2\?/);
  });

  it("rejects a trip without stops", async () => {
    respond(new Response('{"trip":{}}'));
    await expect(getTrip(ref)).rejects.toThrow("Fahrt ohne Halte");
  });

  it("does not start the BVG cooldown if a trip fails", async () => {
    respond(new Response("", { status: 500 }));
    await expect(getTrip(ref)).rejects.toThrow("HTTP 500");
    expect(bvgCoolingDown()).toBe(false);
  });
});

describe("parseDepartures", () => {
  it("remembers which instance knows the trip", () => {
    const [d, without] = parseDepartures([{ tripId: "1|2", stop: { id: "300" } }, {}], "vbb");
    expect(d.trip).toEqual({ id: "1|2", host: "vbb", boardingId: "300" });
    expect(without.trip).toBeNull();
  });
});
