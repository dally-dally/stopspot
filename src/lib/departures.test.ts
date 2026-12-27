import { describe, expect, it } from "vitest";
import {
  addProducts,
  departureTimes,
  filterByProducts,
  groupByDestination,
  hasDeparted,
  hasLiveDepartures,
  nextDepartures,
  parseDepartures,
  shortDestination,
  viaStop,
} from "./departures";

describe("parseDepartures", () => {
  it("accepts an array and a {departures} object, converts delays to minutes", () => {
    const raw = {
      departures: [
        {
          line: { name: "U7", product: "subway" },
          direction: "Rudow",
          when: "2026-10-11T12:05:00+02:00",
          plannedWhen: "2026-10-11T12:03:00+02:00",
          delay: 120,
          platform: "1",
        },
      ],
    };
    expect(parseDepartures(raw)).toEqual([
      {
        trip: null,
        line: "U7",
        product: "subway",
        direction: "Rudow",
        destination: null,
        when: "2026-10-11T12:05:00+02:00",
        plannedWhen: "2026-10-11T12:03:00+02:00",
        delay: 2,
        platform: "1",
        cancelled: false,
      },
    ]);
    expect(parseDepartures(raw.departures)).toHaveLength(1);
  });

  it("ignores unknown products instead of crashing", () => {
    const [d] = parseDepartures([{ line: { name: "X", product: "zeppelin" } }]);
    expect(d.product).toBeNull();
    expect(d.line).toBe("X");
  });

  it("remembers which instance knows the trip", () => {
    const [d, without] = parseDepartures([{ tripId: "1|2", stop: { id: "300" } }, {}], "vbb");
    expect(d.trip).toEqual({ id: "1|2", host: "vbb", boardingId: "300" });
    expect(without.trip).toBeNull();
  });
});

it("shortens destinations for the heading", () => {
  expect(shortDestination("S+U Alexanderplatz Bhf (Berlin)")).toBe("Alexanderplatz");
  expect(shortDestination("S Oranienburg Bhf")).toBe("Oranienburg");
  expect(shortDestination("S+U Berlin Hauptbahnhof [Gleis 1-8]")).toBe("Berlin Hauptbahnhof");
  expect(shortDestination("Steinstücken")).toBe("Steinstücken");
  expect(shortDestination("Nauen, Bahnhof")).toBe("Nauen");
  expect(shortDestination("Stralsund, Hauptbahnhof")).toBe("Stralsund, Hauptbahnhof");
  expect(shortDestination("U Leopoldplatz via S+U Wedding")).toBe("Leopoldplatz");
});

it("reads the via stop from the direction", () => {
  expect(viaStop("S+U Zoologischer Garten via Potsdamer Platz")).toBe("Potsdamer Platz");
  expect(viaStop("S Oranienburg Bhf")).toBeNull();
});

describe("groupByDestination", () => {
  const mexikoplatz = { lat: 52.4372, lon: 13.2321 };
  const to = (direction: string, latitude: number, longitude: number) => ({
    direction,
    destination: { location: { latitude, longitude } },
  });

  it("groups by destination with compass direction, clockwise from north", () => {
    const groups = groupByDestination(
      parseDepartures([
        to("Steinstücken", 52.38905, 13.12988),
        to("S Oranienburg Bhf", 52.7537, 13.2497),
        to("Rathaus Zehlendorf", 52.4333, 13.2589),
        to("S Oranienburg Bhf", 52.7537, 13.2497),
      ]),
      mexikoplatz,
    );
    expect(groups.map((g) => [g.arrow, g.label, g.departures.length])).toEqual([
      ["↑", "Richtung Oranienburg (Norden)", 2],
      ["→", "Richtung Rathaus Zehlendorf (Osten)", 1],
      ["↙", "Richtung Steinstücken (Südwesten)", 1],
    ]);
  });

  it("sorts by U, S, tram, bus within the same direction", () => {
    const north = (direction: string, product: string) => ({
      ...to(direction, 52.6, 13.2321),
      line: { name: "x", product },
    });
    const groups = groupByDestination(
      parseDepartures([
        north("Am Bus", "bus"),
        north("Bahnhof Tram", "tram"),
        north("C S-Bahn", "suburban"),
        north("D U-Bahn", "subway"),
      ]),
      mexikoplatz,
    );
    expect(groups.map((g) => g.name)).toEqual(["D U-Bahn", "C S-Bahn", "Bahnhof Tram", "Am Bus"]);
  });

  it("merges different spellings and routes to the same destination", () => {
    const groups = groupByDestination(
      parseDepartures([
        to("Nauen", 52.6129, 12.8861),
        to("Nauen, Bahnhof", 52.6129, 12.8861),
        to("S+U Zoologischer Garten via Reichstag", 52.5072, 13.3325),
        to("S+U Zoologischer Garten via Potsdamer Platz", 52.5072, 13.3325),
      ]),
      { lat: 52.5215, lon: 13.4115 },
    );
    expect(groups.map((g) => [g.name, g.departures.length])).toEqual([
      ["Nauen", 2],
      ["Zoologischer Garten", 2],
    ]);
  });

  it("gives no compass direction for loop trips back to the stop", () => {
    // Bus 114 from S Wannsee: direction "Heckeshorn", but the API gives S Wannsee as the terminus
    const groups = groupByDestination(
      parseDepartures([to("Heckeshorn", 52.4205, 13.1795)]),
      { lat: 52.4214, lon: 13.1793 },
    );
    expect(groups.map((g) => g.label)).toEqual(["Richtung Heckeshorn"]);
  });

  it("omits the compass direction for ring lines and missing coordinates", () => {
    const groups = groupByDestination(
      parseDepartures([{ direction: "Irgendwo" }, to("Ringbahn S41 ⟳", 52.6, 13.4)]),
      mexikoplatz,
    );
    expect(groups.map((g) => g.label)).toEqual(["Richtung Irgendwo", "Ringbahn S41 ⟳"]);
    expect(groups.map((g) => g.arrow)).toEqual([null, null]);
  });
});

describe("nextDepartures", () => {
  const trips = (pattern: string) =>
    parseDepartures([...pattern].map((c, i) => ({ line: { name: `${i}` }, cancelled: c === "x" })));
  const shown = (pattern: string) => nextDepartures(trips(pattern), 3).map((d) => d.line);

  it("shows cancelled trips in addition to the running ones", () => {
    expect(shown("ooooo")).toEqual(["0", "1", "2"]);
    expect(shown("xoxoox")).toEqual(["0", "1", "2", "3", "4"]);
  });

  it("limits cancelled trips without hiding later departures", () => {
    expect(shown("xxxxxo")).toEqual(["0", "1", "2", "5"]);
  });
});

it("filters departures by product, or not at all without products", () => {
  const departures = parseDepartures([
    { line: { name: "M4", product: "tram" } },
    { line: { name: "U2", product: "subway" } },
    { line: { name: "X", product: "zeppelin" } },
  ]);
  expect(filterByProducts(departures, ["tram", "bus"]).map((d) => d.line)).toEqual(["M4"]);
  expect(filterByProducts(departures, [])).toEqual(departures);
});

it("adds the products of the departures to the known ones", () => {
  const departures = parseDepartures([
    { line: { name: "M4", product: "tram" } },
    { line: { name: "U2", product: "subway" } },
    { line: { name: "X", product: "zeppelin" } },
  ]);
  expect(addProducts(["suburban", "subway"], departures)).toEqual(["subway", "suburban", "tram"]);
  expect(addProducts(["bus"], [])).toEqual(["bus"]);
});

describe("departure time", () => {
  const planned = "2026-10-11T12:05:00+02:00";
  const at = (iso: string) => new Date(iso).getTime();

  it("counts down with the given time", () => {
    const [d] = parseDepartures([{ when: planned, plannedWhen: planned }]);
    expect(departureTimes(d, at("2026-10-11T12:02:00+02:00")).countdown).toBe("3 Min");
    expect(departureTimes(d, at(planned)).countdown).toBe("jetzt");
    expect(departureTimes(d, at("2026-10-11T11:00:00+02:00")).countdown).toBeNull();
    expect(hasDeparted(d, at("2026-10-11T12:05:30+02:00"))).toBe(false);
    expect(hasDeparted(d, at("2026-10-11T12:06:30+02:00"))).toBe(true);
  });

  it("marks cancelled trips and shows only the planned time", () => {
    const [d] = parseDepartures([{ when: null, plannedWhen: planned, cancelled: true }]);
    expect(d.cancelled).toBe(true);
    const times = departureTimes(d, at("2026-10-11T12:02:00+02:00"));
    expect(times.clock).toMatch(/^\d{2}:05$/);
    expect(times.countdown).toBeNull();
  });
});

it("has no live departures for OSM stops", () => {
  expect(hasLiveDepartures("osm-123")).toBe(false);
  expect(hasLiveDepartures("vbb-8010205")).toBe(false);
  expect(hasLiveDepartures("900100003")).toBe(true);
});
