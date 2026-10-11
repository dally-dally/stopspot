import { describe, expect, it } from "vitest";
import { hasLiveDepartures, parseDepartures } from "./departures";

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

it("hat keine Live-Abfahrten für OSM-Haltestellen", () => {
  expect(hasLiveDepartures("osm-123")).toBe(false);
  expect(hasLiveDepartures("vbb-8010205")).toBe(false);
  expect(hasLiveDepartures("900100003")).toBe(true);
});
