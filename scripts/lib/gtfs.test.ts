import { describe, expect, it } from "vitest";
import {
  displayName,
  isHafasId,
  matchOrphan,
  parseCsvLine,
  productForRoute,
  replacementRoutes,
  sortLines,
  stationKey,
  stationLines,
} from "./gtfs";

describe("parseCsvLine", () => {
  it("liest gequotete und ungequotete Felder, auch mit Kommas und Escapes", () => {
    expect(parseCsvLine('"a",1,"b, c","",,"x ""y"""')).toEqual(["a", "1", "b, c", "", "", 'x "y"']);
  });
});

describe("productForRoute", () => {
  it("bildet VBB-Routentypen ab", () => {
    expect(productForRoute(109, "S41")).toBe("suburban");
    expect(productForRoute(400, "U7")).toBe("subway");
    expect(productForRoute(900, "M10")).toBe("tram");
    expect(productForRoute(700, "M19")).toBe("bus");
    expect(productForRoute(3, "248")).toBe("bus");
    expect(productForRoute(1000, "F10")).toBe("ferry");
    expect(productForRoute(100, "RE1")).toBe("regional");
    expect(productForRoute(106, "RB12")).toBe("regional");
    expect(productForRoute(100, "ICE 1004")).toBe("express");
    expect(productForRoute(1700, "?")).toBeNull();
  });
});

describe("stationKey", () => {
  it("fasst Station, Bahnsteige und Masten zusammen", () => {
    expect(stationKey("de:11000:900100003")).toBe("900100003");
    expect(stationKey("de:11000:900100003::2")).toBe("900100003");
    expect(stationKey("de:12070:900215110:1:50")).toBe("900215110");
    expect(stationKey("kaputt")).toBeNull();
  });

  it("erkennt HAFAS-IDs", () => {
    expect(isHafasId("900100003")).toBe(true);
    expect(isHafasId("8010205")).toBe(false);
  });
});

describe("sortLines", () => {
  it("sortiert nach Verkehrsmittel und natürlich, ohne Duplikate", () => {
    expect(
      sortLines([
        { name: "248", product: "bus" },
        { name: "M19", product: "bus" },
        { name: "U7", product: "subway" },
        { name: "M19", product: "bus" },
        { name: "U6", product: "subway" },
        { name: "S1", product: "suburban" },
      ]),
    ).toEqual(["U6", "U7", "S1", "M19", "248"]);
  });
});

describe("replacementRoutes", () => {
  it("erkennt Ersatzbusse am Namen der ersetzten Linie beim selben Unternehmen", () => {
    const sev = replacementRoutes([
      { id: "u2", agency: "796", name: "U2", product: "subway" },
      { id: "u2-sev", agency: "796", name: "U2", product: "bus" },
      { id: "m1", agency: "796", name: "M1", product: "tram" },
      { id: "m1-sev", agency: "796", name: "M1", product: "bus" },
      { id: "m19", agency: "796", name: "M19", product: "bus" },
      // gleicher Name bei anderem Unternehmen ist keine Ersatzlinie
      { id: "61-bus", agency: "32", name: "61", product: "bus" },
      { id: "61-tram", agency: "796", name: "61", product: "tram" },
    ]);
    expect([...sev].sort()).toEqual(["m1-sev", "u2-sev"]);
  });
});

it("entfernt den Zusatz (Berlin)", () => {
  expect(displayName("S+U Alexanderplatz Bhf (Berlin)")).toBe("S+U Alexanderplatz Bhf");
  expect(displayName("U Alexanderplatz (Berlin) [Tram]")).toBe("U Alexanderplatz [Tram]");
  expect(displayName("Berlin, Kleiner Stern")).toBe("Kleiner Stern");
  expect(displayName("Potsdam, Hauptbahnhof")).toBe("Potsdam, Hauptbahnhof");
});

describe("matchOrphan", () => {
  const stations = [
    { key: "900057171", name: "Mansteinstr.", lat: 52.4934, lon: 13.36616 },
    { key: "900067402", name: "Preysingstr.", lat: 52.42739, lon: 13.36496 },
  ];

  it("ordnet einen Mast ohne DHID der gleichnamigen Station daneben zu", () => {
    expect(matchOrphan({ name: "Mansteinstr.", lat: 52.493607, lon: 13.3666 }, stations)).toBe(
      "900057171",
    );
  });

  it("macht ohne passende Station eine eigene Haltestelle daraus", () => {
    expect(
      matchOrphan({ name: "Preysingstr./Malteserstr.", lat: 52.424659, lon: 13.357311 }, stations),
    ).toBeNull();
    // gleicher Name, aber zu weit weg
    expect(matchOrphan({ name: "Mansteinstr.", lat: 52.5, lon: 13.4 }, stations)).toBeNull();
  });
});

describe("stationLines", () => {
  const u2 = { id: "u2", agency: "796", name: "U2", product: "subway" as const };
  const u2Sev = { id: "u2-sev", agency: "796", name: "U2", product: "bus" as const };
  const u6Sev = { id: "u6-sev", agency: "796", name: "U6", product: "bus" as const };
  const m2Sev = { id: "m2-sev", agency: "796", name: "M2", product: "bus" as const };
  const n6 = { id: "n6", agency: "796", name: "N6", product: "bus" as const };
  const sev = new Set(["u2-sev", "u6-sev", "m2-sev"]);

  it("blendet Ersatzbusse aus, wenn die echte Linie hier hält", () => {
    const lines = stationLines(
      [
        { route: u2, stops: 1200 },
        { route: u2Sev, stops: 500 },
        { route: n6, stops: 30 },
      ],
      sev,
    );
    expect(lines.map((l) => l.name)).toEqual(["U2", "N6"]);
  });

  it("zeigt länger fahrende Ersatzbusse als SEV, wenn die Linie hier gerade nicht fährt", () => {
    expect(
      stationLines(
        [
          { route: u6Sev, stops: 700 },
          { route: m2Sev, stops: 14 }, // nur ein Wochenende
          { route: n6, stops: 30 },
        ],
        sev,
      ),
    ).toEqual([
      { name: "N6", product: "bus" },
      { name: "SEV U6", product: "bus" },
    ]);
  });
});
