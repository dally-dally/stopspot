import { describe, expect, it } from "vitest";
import { dedupeSuggestions, parseNominatimPlace, parsePhotonFeature } from "./geocoding";

describe("parsePhotonFeature", () => {
  it("baut Kurzlabel aus Straße, Hausnummer und Bezirk", () => {
    const place = parsePhotonFeature({
      geometry: { coordinates: [13.3888764, 52.4895356] },
      properties: {
        osm_type: "N",
        osm_id: 2495554522,
        street: "Bergmannstraße",
        housenumber: "5",
        district: "Kreuzberg",
        postcode: "10961",
        city: "Berlin",
      },
    });
    expect(place).toEqual({
      id: "N2495554522",
      short: "Bergmannstraße 5, Kreuzberg",
      label: "Bergmannstraße 5, 10961 Berlin, Deutschland",
      lat: 52.4895356,
      lon: 13.3888764,
    });
  });

  it("nutzt den Namen, wenn es keine Straße gibt", () => {
    const place = parsePhotonFeature({
      geometry: { coordinates: [13.4, 52.5] },
      properties: { name: "Tempelhofer Feld", city: "Berlin" },
    });
    expect(place.short).toBe("Tempelhofer Feld, Berlin");
  });
});

describe("parseNominatimPlace", () => {
  it("baut Kurzlabel wie bisher", () => {
    const place = parseNominatimPlace({
      place_id: 1,
      display_name: "5, Bergmannstraße, Kreuzberg, Berlin",
      lat: "52.49",
      lon: "13.39",
      address: { road: "Bergmannstraße", house_number: "5", suburb: "Kreuzberg" },
    });
    expect(place.short).toBe("Bergmannstraße 5, Kreuzberg");
    expect(place.lat).toBe(52.49);
  });
});

describe("dedupeSuggestions", () => {
  const at = (name?: string) => ({
    geometry: { coordinates: [13.4, 52.53] as [number, number] },
    properties: { osm_type: "N", osm_id: name ? name.length : 0, name, street: "Torstraße", housenumber: "1", district: "Mitte" },
  });

  it("fasst Geschäfte an derselben Adresse zusammen und bevorzugt die reine Adresse", () => {
    const places = dedupeSuggestions([at("Soho House"), at("The Store"), at()]);
    expect(places).toHaveLength(1);
    expect(places[0].label).toBe("Torstraße 1, Deutschland");
  });
});
