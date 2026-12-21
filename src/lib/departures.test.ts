import { describe, expect, it } from "vitest";
import { departureLabel, hasDeparted, hasLiveDepartures, parseDepartures } from "./departures";

describe("parseDepartures", () => {
  it("akzeptiert Array und {departures}-Objekt, rechnet Verspätung in Minuten", () => {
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
        line: "U7",
        product: "subway",
        direction: "Rudow",
        when: "2026-10-11T12:05:00+02:00",
        plannedWhen: "2026-10-11T12:03:00+02:00",
        delay: 2,
        platform: "1",
        cancelled: false,
      },
    ]);
    expect(parseDepartures(raw.departures)).toHaveLength(1);
  });

  it("ignoriert unbekannte Produkte statt abzustürzen", () => {
    const [d] = parseDepartures([{ line: { name: "X", product: "zeppelin" } }]);
    expect(d.product).toBeNull();
    expect(d.line).toBe("X");
  });
});

describe("Abfahrtszeit", () => {
  const planned = "2026-10-11T12:05:00+02:00";
  const at = (iso: string) => new Date(iso).getTime();

  it("zählt mit der übergebenen Zeit herunter", () => {
    const [d] = parseDepartures([{ when: planned, plannedWhen: planned }]);
    expect(departureLabel(d, at("2026-10-11T12:02:00+02:00"))).toMatch(/^3 Min · /);
    expect(departureLabel(d, at(planned))).toMatch(/^jetzt · /);
    expect(hasDeparted(d, at("2026-10-11T12:05:30+02:00"))).toBe(false);
    expect(hasDeparted(d, at("2026-10-11T12:06:30+02:00"))).toBe(true);
  });

  it("markiert Ausfälle und zeigt nur die Planzeit", () => {
    const [d] = parseDepartures([{ when: null, plannedWhen: planned, cancelled: true }]);
    expect(d.cancelled).toBe(true);
    expect(departureLabel(d, at("2026-10-11T12:02:00+02:00"))).toMatch(/^\d{2}:05$/);
  });
});

it("hat keine Live-Abfahrten für OSM-Haltestellen", () => {
  expect(hasLiveDepartures("osm-123")).toBe(false);
  expect(hasLiveDepartures("vbb-8010205")).toBe(false);
  expect(hasLiveDepartures("900100003")).toBe(true);
});
