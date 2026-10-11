export type Product =
  | "subway"
  | "suburban"
  | "tram"
  | "bus"
  | "regional"
  | "express"
  | "ferry";

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface Place extends GeoPoint {
  id: string;
  label: string;
  short: string;
}

export interface Stop extends GeoPoint {
  id: string;
  name: string;
  distance: number;
  products: Product[];
  lines: string[];
}

export interface Departure {
  line: string;
  product: Product | null;
  direction: string;
  when: string | null;
  plannedWhen: string | null;
  delay: number | null;
  platform: string | null;
}

export interface Route {
  coords: [number, number][];
  distance: number;
  duration: number;
  fallback: boolean;
}

const BERLIN_VIEWBOX = "13.0884,52.6755,13.7612,52.3382";

/* ---------------------------------------------------------------- geocoding */

export async function geocode(query: string): Promise<Place[]> {
  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1` +
    `&limit=6&countrycodes=de&bounded=1&viewbox=${BERLIN_VIEWBOX}` +
    `&q=${encodeURIComponent(query)}`;

  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Adresssuche nicht erreichbar");
  const data: any[] = await res.json();

  return data.map((d) => {
    const a = d.address ?? {};
    const street = [a.road, a.house_number].filter(Boolean).join(" ");
    const area = a.suburb ?? a.city_district ?? a.borough ?? a.town ?? "Berlin";
    return {
      id: String(d.place_id),
      label: d.display_name as string,
      short: street ? `${street}, ${area}` : (d.name || d.display_name.split(",")[0]) + `, ${area}`,
      lat: parseFloat(d.lat),
      lon: parseFloat(d.lon),
    };
  });
}

export async function reverseGeocode(p: GeoPoint): Promise<Place> {
  const url =
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18` +
    `&lat=${p.lat}&lon=${p.lon}`;
  try {
    const res = await fetch(url);
    const d = await res.json();
    const a = d.address ?? {};
    const street = [a.road, a.house_number].filter(Boolean).join(" ");
    const area = a.suburb ?? a.city_district ?? a.borough ?? "Berlin";
    return {
      id: String(d.place_id ?? Date.now()),
      label: d.display_name ?? "Gewählter Punkt",
      short: street ? `${street}, ${area}` : "Gewählter Punkt",
      lat: p.lat,
      lon: p.lon,
    };
  } catch {
    return {
      id: String(Date.now()),
      label: `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`,
      short: "Gewählter Punkt",
      ...p,
    };
  }
}

/* -------------------------------------------------------------------- stops */

export function haversine(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

const PRODUCT_KEYS: Product[] = [
  "suburban",
  "subway",
  "tram",
  "bus",
  "regional",
  "express",
  "ferry",
];

async function stopsFromBvg(center: GeoPoint, radius: number): Promise<Stop[]> {
  const url =
    `https://v6.bvg.transport.rest/locations/nearby?latitude=${center.lat}` +
    `&longitude=${center.lon}&results=40&distance=${radius}&linesOfStops=true&pretty=false`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  const res = await fetch(url, { signal: ctrl.signal });
  clearTimeout(t);
  if (!res.ok) throw new Error("bvg");
  const data: any[] = await res.json();

  return data
    .filter((d) => d.location?.latitude && d.type === "stop")
    .map((d) => {
      const products = PRODUCT_KEYS.filter((p) => d.products?.[p]);
      const lines: string[] = Array.from(
        new Set<string>((d.lines ?? []).map((l: any) => l.name?.replace(/\s+/g, " ").trim())),
      ).filter(Boolean) as string[];
      const stop: Stop = {
        id: String(d.id),
        name: d.name as string,
        lat: d.location.latitude,
        lon: d.location.longitude,
        distance:
          typeof d.distance === "number"
            ? d.distance
            : haversine(center, { lat: d.location.latitude, lon: d.location.longitude }),
        products,
        lines: lines.slice(0, 14),
      };
      return stop;
    })
    .filter((s) => s.products.length > 0);
}

function classifyOsm(tags: Record<string, string>): Product[] {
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

async function stopsFromOverpass(center: GeoPoint, radius: number): Promise<Stop[]> {
  const around = `around:${radius},${center.lat},${center.lon}`;
  const q = `[out:json][timeout:25];
(
  node(${around})["highway"="bus_stop"];
  node(${around})["railway"~"^(station|halt|tram_stop)$"];
  node(${around})["public_transport"="station"];
  node(${around})["amenity"="ferry_terminal"];
);
out body 120;`;

  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    body: "data=" + encodeURIComponent(q),
  });
  if (!res.ok) throw new Error("Overpass nicht erreichbar");
  const data = await res.json();

  const raw: Stop[] = (data.elements ?? [])
    .filter((e: any) => e.tags?.name)
    .map((e: any) => ({
      id: `osm-${e.id}`,
      name: e.tags.name as string,
      lat: e.lat,
      lon: e.lon,
      distance: haversine(center, { lat: e.lat, lon: e.lon }),
      products: classifyOsm(e.tags),
      lines: (e.tags["route_ref"] ?? "")
        .split(";")
        .map((s: string) => s.trim())
        .filter(Boolean)
        .slice(0, 14),
    }))
    .filter((s: Stop) => s.products.length > 0);

  // Haltestellen mit gleichem Namen zusammenfassen (nächstgelegene gewinnt)
  const byName = new Map<string, Stop>();
  for (const s of raw.sort((a, b) => a.distance - b.distance)) {
    const key = s.name.replace(/^(S\+U|S|U)\s+/, "").toLowerCase();
    const found = byName.get(key);
    if (!found) byName.set(key, s);
    else {
      found.products = [...new Set([...found.products, ...s.products])];
      found.lines = [...new Set([...found.lines, ...s.lines])].slice(0, 14);
    }
  }
  return [...byName.values()];
}

export async function findStops(
  center: GeoPoint,
  radius: number,
): Promise<{ stops: Stop[]; source: "bvg" | "osm" }> {
  try {
    const stops = await stopsFromBvg(center, radius);
    if (stops.length) return { stops: sortStops(stops), source: "bvg" };
    throw new Error("leer");
  } catch {
    const stops = await stopsFromOverpass(center, radius);
    return { stops: sortStops(stops), source: "osm" };
  }
}

function sortStops(stops: Stop[]): Stop[] {
  return stops.sort((a, b) => a.distance - b.distance).slice(0, 40);
}

/* --------------------------------------------------------------- departures */

export async function getDepartures(stopId: string): Promise<Departure[]> {
  if (stopId.startsWith("osm-")) return [];
  const url =
    `https://v6.bvg.transport.rest/stops/${encodeURIComponent(stopId)}/departures` +
    `?duration=45&results=12&pretty=false`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Abfahrten nicht verfügbar");
  const data = await res.json();
  const list = Array.isArray(data) ? data : (data.departures ?? []);
  return list.map((d: any) => ({
    line: d.line?.name ?? "?",
    product: (d.line?.product as Product) ?? null,
    direction: d.direction ?? d.destination?.name ?? "",
    when: d.when ?? null,
    plannedWhen: d.plannedWhen ?? null,
    delay: typeof d.delay === "number" ? Math.round(d.delay / 60) : null,
    platform: d.platform ?? null,
  }));
}

/* ------------------------------------------------------------------ routing */

export async function getWalkingRoute(from: GeoPoint, to: GeoPoint): Promise<Route> {
  const coordStr = `${from.lon},${from.lat};${to.lon},${to.lat}`;
  try {
    const res = await fetch(
      `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coordStr}` +
        `?overview=full&geometries=geojson`,
    );
    if (!res.ok) throw new Error("routing");
    const data = await res.json();
    const r = data.routes?.[0];
    if (!r) throw new Error("no route");
    return {
      coords: r.geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]),
      distance: Math.round(r.distance),
      duration: Math.round(r.duration),
      fallback: false,
    };
  } catch {
    const d = haversine(from, to);
    return {
      coords: [
        [from.lat, from.lon],
        [to.lat, to.lon],
      ],
      distance: d,
      duration: Math.round((d / 1.35) * 1.25),
      fallback: true,
    };
  }
}
