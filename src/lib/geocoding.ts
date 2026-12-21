import { fetchJson } from "./http";
import type { GeoPoint, Place } from "./types";

const BERLIN_BBOX = { west: 13.0884, south: 52.3382, east: 13.7612, north: 52.6755 };

/* ------------------------------------------------------------- Nominatim */
// Nominatim nur für explizite Suchen (Enter, Beispiele, Kartenklick) – die
// Usage Policy verbietet Autocomplete und erlaubt max. 1 Anfrage/Sekunde.

interface NominatimAddress {
  road?: string;
  house_number?: string;
  suburb?: string;
  city_district?: string;
  borough?: string;
  town?: string;
}

export interface NominatimPlace {
  place_id: number;
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
  address?: NominatimAddress;
}

function streetOf(a: NominatimAddress): string {
  return [a.road, a.house_number].filter(Boolean).join(" ");
}

export function parseNominatimPlace(d: NominatimPlace): Place {
  const a = d.address ?? {};
  const street = streetOf(a);
  const area = a.suburb ?? a.city_district ?? a.borough ?? a.town ?? "Berlin";
  return {
    id: String(d.place_id),
    label: d.display_name,
    short: street ? `${street}, ${area}` : `${d.name || d.display_name.split(",")[0]}, ${area}`,
    lat: parseFloat(d.lat),
    lon: parseFloat(d.lon),
  };
}

export async function searchAddress(query: string, signal?: AbortSignal): Promise<Place[]> {
  const { west, south, east, north } = BERLIN_BBOX;
  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1` +
    `&limit=6&countrycodes=de&bounded=1&viewbox=${west},${north},${east},${south}` +
    `&q=${encodeURIComponent(query)}`;
  const data = await fetchJson<NominatimPlace[]>(url, {
    signal,
    init: { headers: { Accept: "application/json" } },
  });
  return data.map(parseNominatimPlace);
}

/** Punkt ohne (bekannte) Adresse, z. B. direkt nach einem Kartenklick. */
export function pointPlace({ lat, lon }: GeoPoint): Place {
  return {
    id: `${lat},${lon}`,
    label: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
    short: "Gewählter Punkt",
    lat,
    lon,
  };
}

export async function reverseGeocode(p: GeoPoint): Promise<Place> {
  const url =
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18` +
    `&lat=${p.lat}&lon=${p.lon}`;
  try {
    const d = await fetchJson<Partial<NominatimPlace>>(url);
    const a = d.address ?? {};
    const street = streetOf(a);
    const area = a.suburb ?? a.city_district ?? a.borough ?? "Berlin";
    return {
      id: String(d.place_id ?? Date.now()),
      label: d.display_name ?? "Gewählter Punkt",
      short: street ? `${street}, ${area}` : "Gewählter Punkt",
      lat: p.lat,
      lon: p.lon,
    };
  } catch {
    return pointPlace(p);
  }
}

/* ---------------------------------------------------------------- Photon */
// Photon (komoot) ist für Search-as-you-type gedacht.

export interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_type?: string;
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    district?: string;
    locality?: string;
  };
}

export function parsePhotonFeature(f: PhotonFeature): Place {
  const p = f.properties;
  const [lon, lat] = f.geometry.coordinates;
  const street = [p.street, p.housenumber].filter(Boolean).join(" ");
  const area = p.district ?? p.locality ?? p.city ?? "Berlin";
  const label = [p.name, street, [p.postcode, p.city].filter(Boolean).join(" "), "Deutschland"]
    .filter(Boolean)
    .join(", ");
  return {
    id: `${p.osm_type ?? "?"}${p.osm_id ?? `${lat},${lon}`}`,
    label,
    short: street ? `${street}, ${area}` : `${p.name ?? "Unbenannter Ort"}, ${area}`,
    lat,
    lon,
  };
}

export async function suggestAddresses(query: string, signal?: AbortSignal): Promise<Place[]> {
  const { west, south, east, north } = BERLIN_BBOX;
  const url =
    `https://photon.komoot.io/api/?limit=6&lang=de` +
    `&bbox=${west},${south},${east},${north}&q=${encodeURIComponent(query)}`;
  const data = await fetchJson<{ features: PhotonFeature[] }>(url, { signal, timeout: 6000 });
  return dedupeSuggestions(data.features);
}

/**
 * Photon liefert jedes Geschäft an einer Adresse als eigenen Treffer. Gleiche Kurzlabels
 * werden zusammengefasst; bevorzugt wird der reine Adresstreffer (ohne Namen).
 */
export function dedupeSuggestions(features: PhotonFeature[]): Place[] {
  const byShort = new Map<string, { place: Place; named: boolean }>();
  for (const f of features) {
    const place = parsePhotonFeature(f);
    const named = !!f.properties.name;
    const existing = byShort.get(place.short);
    if (!existing || (existing.named && !named)) byShort.set(place.short, { place, named });
  }
  return [...byShort.values()].map((e) => e.place);
}
