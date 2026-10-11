import { haversine } from "./geo";
import { fetchJson, HttpError, isAbortError } from "./http";
import type { GeoPoint, Product, Stop, StopSource } from "./types";
import { loadVbbStops, nearbyVbbStops } from "./vbbStops";

/** Obergrenze für Liste und Karte. Bei 3 km Umkreis sind es in Berlin bis ~200 Haltestellen. */
const MAX_STOPS = 300;
const MAX_LINES = 14;

/** So lange wird auf die BVG-Schnittstelle gewartet, danach gelten die Offline-Daten. */
export const BVG_TIMEOUT_MS = 3000;

/**
 * Nach einem Fehler wird die BVG-Schnittstelle so lange übersprungen, damit nicht jede
 * Suche erneut auf den Timeout wartet. In sessionStorage, damit es einen Reload übersteht.
 */
const BVG_COOLDOWN_MS = 2 * 60_000;
const BVG_COOLDOWN_KEY = "bvg-unavailable-until";
let bvgUnavailableUntil = 0;

function bvgCoolingDown(): boolean {
  try {
    bvgUnavailableUntil = Math.max(
      bvgUnavailableUntil,
      Number(sessionStorage.getItem(BVG_COOLDOWN_KEY)) || 0,
    );
  } catch {
    // sessionStorage nicht verfügbar (z. B. privater Modus) – nur im Speicher merken
  }
  return Date.now() < bvgUnavailableUntil;
}

function markBvgUnavailable() {
  bvgUnavailableUntil = Date.now() + BVG_COOLDOWN_MS;
  try {
    sessionStorage.setItem(BVG_COOLDOWN_KEY, String(bvgUnavailableUntil));
  } catch {
    // siehe oben
  }
}

/** Zwischenstände für die Ladeanzeige. */
export type StopsProgress =
  | "vbb-unavailable" // Offline-Datei nicht ladbar, Fallback auf OSM
  | "osm-busy"; // Overpass ausgelastet, zweiter Versuch

/* ------------------------------------------------------------------- BVG */

const BVG_PRODUCT_KEYS: Product[] = [
  "suburban",
  "subway",
  "tram",
  "bus",
  "regional",
  "express",
  "ferry",
];

export interface BvgLocation {
  type: string;
  id: string;
  name: string;
  distance?: number;
  location?: { latitude?: number; longitude?: number };
  products?: Partial<Record<Product, boolean>>;
  lines?: { name?: string }[];
}

export function parseBvgStops(center: GeoPoint, data: BvgLocation[]): Stop[] {
  const stops: Stop[] = [];
  for (const d of data) {
    const lat = d.location?.latitude;
    const lon = d.location?.longitude;
    if (d.type !== "stop" || !lat || !lon) continue;

    const products = BVG_PRODUCT_KEYS.filter((p) => d.products?.[p]);
    if (products.length === 0) continue;

    const lines = [
      ...new Set(
        (d.lines ?? []).map((l) => l.name?.replace(/\s+/g, " ").trim()).filter(Boolean) as string[],
      ),
    ];
    stops.push({
      id: String(d.id),
      // wie in den Offline-Daten ohne redundanten Ortszusatz
      name: d.name.replace(/\s*\(Berlin\)/, ""),
      lat,
      lon,
      distance: typeof d.distance === "number" ? d.distance : haversine(center, { lat, lon }),
      products,
      lines: lines.slice(0, MAX_LINES),
    });
  }
  return stops;
}

async function stopsFromBvg(center: GeoPoint, radius: number, signal?: AbortSignal) {
  const url =
    `https://v6.bvg.transport.rest/locations/nearby?latitude=${center.lat}` +
    `&longitude=${center.lon}&results=${MAX_STOPS}&distance=${radius}&linesOfStops=true&pretty=false`;
  const data = await fetchJson<BvgLocation[]>(url, { signal, timeout: BVG_TIMEOUT_MS });
  return parseBvgStops(center, data);
}

/* ------------------------------------------------------- OpenStreetMap */

export function classifyOsm(tags: Record<string, string>): Product[] {
  const out = new Set<Product>();
  const name = tags.name ?? "";
  if (tags.subway === "yes" || tags.station === "subway" || /^U\s|^S\+U\s/.test(name))
    out.add("subway");
  if (tags.light_rail === "yes" || tags.station === "light_rail" || /^S\s|^S\+U\s/.test(name))
    out.add("suburban");
  if (tags.tram === "yes" || tags.railway === "tram_stop") out.add("tram");
  if (tags.bus === "yes" || tags.highway === "bus_stop" || tags.trolleybus === "yes")
    out.add("bus");
  if (tags.train === "yes" && !out.has("suburban")) out.add("regional");
  if (tags.ferry === "yes" || tags.amenity === "ferry_terminal") out.add("ferry");
  if (out.size === 0 && tags.railway === "station") out.add("regional");
  return [...out];
}

/** In OSM ist jeder Bahnsteig/Mast ein eigener Knoten; große Umsteigeknoten sind weitläufig. */
const SAME_STOP_MAX_DISTANCE = 600;

/**
 * Fasst Knoten mit gleichem Namen zu einer Haltestelle zusammen (die nächstgelegene
 * gewinnt) – aber nur, wenn sie nah beieinander liegen. Zwei „Hauptstraße“ in
 * verschiedenen Kiezen bleiben getrennt.
 */
export function mergeStopsByName(stops: Stop[]): Stop[] {
  const groups = new Map<string, Stop[]>();
  for (const s of [...stops].sort((a, b) => a.distance - b.distance)) {
    const key = s.name.replace(/^(S\+U|S|U)\s+/, "").toLowerCase();
    const group = groups.get(key) ?? [];
    const found = group.find((g) => haversine(g, s) <= SAME_STOP_MAX_DISTANCE);
    if (found) {
      found.products = [...new Set([...found.products, ...s.products])];
      found.lines = [...new Set([...found.lines, ...s.lines])].slice(0, MAX_LINES);
    } else {
      group.push({ ...s });
      groups.set(key, group);
    }
  }
  return [...groups.values()].flat();
}

interface OverpassElement {
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

async function stopsFromOverpass(
  center: GeoPoint,
  radius: number,
  signal?: AbortSignal,
  onBusy?: () => void,
) {
  const around = `around:${radius},${center.lat},${center.lon}`;
  const q = `[out:json][timeout:25];
(
  node(${around})["highway"="bus_stop"];
  node(${around})["railway"~"^(station|halt|tram_stop)$"];
  node(${around})["public_transport"="station"];
  node(${around})["amenity"="ferry_terminal"];
);
out body 120;`;

  const request = () =>
    fetchJson<{ elements?: OverpassElement[] }>("https://overpass-api.de/api/interpreter", {
      signal,
      timeout: 25_000,
      init: { method: "POST", body: "data=" + encodeURIComponent(q) },
    });

  let data;
  try {
    data = await request();
  } catch (e) {
    // 429/504 = Server ausgelastet – ein zweiter Versuch klappt oft.
    if (!(e instanceof HttpError && (e.status === 429 || e.status === 504))) throw e;
    onBusy?.();
    await new Promise((r) => setTimeout(r, 1500));
    signal?.throwIfAborted();
    data = await request();
  }

  const raw: Stop[] = [];
  for (const e of data.elements ?? []) {
    if (!e.tags?.name) continue;
    const products = classifyOsm(e.tags);
    if (products.length === 0) continue;
    raw.push({
      id: `osm-${e.id}`,
      name: e.tags.name,
      lat: e.lat,
      lon: e.lon,
      distance: haversine(center, e),
      products,
      lines: (e.tags.route_ref ?? "")
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, MAX_LINES),
    });
  }
  return mergeStopsByName(raw);
}

/* ------------------------------------------------------------------------ */

function sortStops(stops: Stop[]): Stop[] {
  return [...stops].sort((a, b) => a.distance - b.distance).slice(0, MAX_STOPS);
}

type StopsResult = { stops: Stop[]; source: StopSource; asOf?: string };

/**
 * 1. BVG-Schnittstelle (live), max. BVG_TIMEOUT_MS.
 * 2. Kein Treffer, Fehler oder Timeout → mitgelieferte VBB-Fahrplandaten (offline, sofort).
 * 3. Nur falls die Offline-Datei nicht lädt → OpenStreetMap über Overpass.
 */
export async function findStops(
  center: GeoPoint,
  radius: number,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (p: StopsProgress) => void } = {},
): Promise<StopsResult> {
  if (!bvgCoolingDown()) {
    try {
      const stops = await stopsFromBvg(center, radius, signal);
      if (stops.length) return { stops: sortStops(stops), source: "bvg" };
    } catch (e) {
      if (isAbortError(e)) throw e;
      markBvgUnavailable();
    }
  }

  try {
    const data = await loadVbbStops();
    signal?.throwIfAborted();
    return {
      stops: nearbyVbbStops(data.stops, center, radius, MAX_STOPS),
      source: "vbb",
      asOf: data.generated,
    };
  } catch (e) {
    if (isAbortError(e)) throw e;
    onProgress?.("vbb-unavailable");
  }
  const stops = await stopsFromOverpass(center, radius, signal, () => onProgress?.("osm-busy"));
  return { stops: sortStops(stops), source: "osm" };
}
