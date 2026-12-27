import { BVG_TIMEOUT_MS, bvgCoolingDown, markBvgUnavailable } from "./bvgStatus";
import { bearing, haversine } from "./geo";
import { fetchJson, HttpError, isAbortError } from "./http";
import { isProduct, PRODUCTS, type Departure, type GeoPoint, type Product } from "./types";

export interface BvgDeparture {
  line?: { name?: string; product?: string };
  direction?: string;
  destination?: { name?: string; location?: { latitude?: number; longitude?: number } };
  when?: string | null;
  plannedWhen?: string | null;
  delay?: number | null;
  platform?: string | null;
  /** Fahrt fällt aus; „when“ ist dann null, „plannedWhen“ bleibt gesetzt */
  cancelled?: boolean;
}

export function parseDepartures(data: BvgDeparture[] | { departures?: BvgDeparture[] }) {
  const list = Array.isArray(data) ? data : (data.departures ?? []);
  return list.map((d): Departure => {
    const { latitude: lat, longitude: lon } = d.destination?.location ?? {};
    return {
      line: d.line?.name ?? "?",
      product: isProduct(d.line?.product) ? d.line.product : null,
      direction: d.direction ?? d.destination?.name ?? "",
      destination: lat != null && lon != null ? { lat, lon } : null,
      when: d.when ?? null,
      plannedWhen: d.plannedWhen ?? null,
      delay: typeof d.delay === "number" ? Math.round(d.delay / 60) : null,
      platform: d.platform ?? null,
      cancelled: d.cancelled === true,
    };
  });
}

const COMPASS = [
  { arrow: "↑", name: "Norden" },
  { arrow: "↗", name: "Nordosten" },
  { arrow: "→", name: "Osten" },
  { arrow: "↘", name: "Südosten" },
  { arrow: "↓", name: "Süden" },
  { arrow: "↙", name: "Südwesten" },
  { arrow: "←", name: "Westen" },
  { arrow: "↖", name: "Nordwesten" },
] as const;

/** Näher liegt die Endstation praktisch an der Haltestelle selbst (Schleifenfahrt). */
const MIN_COMPASS_DISTANCE_M = 150;

const VIA = /\s+via\s+(.+)$/;

/** "S+U Zoologischer Garten via Reichstag" → "Reichstag" */
export function viaStop(direction: string): string | null {
  return VIA.exec(direction)?.[1] ?? null;
}

/**
 * "S+U Alexanderplatz Bhf (Berlin) [Gleis 1-8]" → "Alexanderplatz", "Nauen, Bahnhof" → "Nauen".
 * Ein „via …“ fällt weg, damit alle Fahrten zum selben Ziel in einer Gruppe landen.
 */
export function shortDestination(name: string): string {
  return name
    .replace(VIA, "")
    .replace(/\s*\[[^\]]*\]/g, "")
    .replace(/\s*\(Berlin\)/g, "")
    .replace(/^(S\+U|S|U)\s+/, "")
    .replace(/(\s+Bhf|,\s*Bahnhof)$/, "")
    .trim();
}

/** Rang des Verkehrsmittels nach der Reihenfolge in PRODUCTS: U, S, Tram, Bus, … */
function productRank(departures: Departure[]): number {
  return Math.min(
    ...departures.map((d) => (d.product ? PRODUCTS.indexOf(d.product) : PRODUCTS.length)),
  );
}

/**
 * Eine Gruppe je Endstation, beschriftet mit der Himmelsrichtung, in der sie (Luftlinie ab
 * der Haltestelle) liegt. Sortiert im Uhrzeigersinn ab Norden, bei gleicher Richtung nach
 * Verkehrsmittel, dann nach Name; innerhalb einer Gruppe bleibt die Zeitfolge.
 * Schleifenfahrten enden wieder an der Haltestelle und haben deshalb keine Himmelsrichtung.
 * Der Pfeil ist vom Text getrennt, damit Screenreader ihn nicht vorlesen.
 */
export function groupByDestination(departures: Departure[], from: GeoPoint) {
  const groups = new Map<
    string,
    { name: string; label: string; arrow: string | null; order: number; departures: Departure[] }
  >();
  for (const d of departures) {
    // Die „Endstation“ der Ringbahn ist ein beliebiger Punkt auf dem Ring
    const ring = d.direction.startsWith("Ringbahn");
    const name = ring ? d.direction : shortDestination(d.direction);
    let group = groups.get(name);
    if (!group) {
      const sector =
        !ring && d.destination && haversine(from, d.destination) >= MIN_COMPASS_DISTANCE_M
          ? Math.round(bearing(from, d.destination) / 45) % 8
          : null;
      const compass = sector === null ? null : COMPASS[sector];
      let label = name || "Weitere";
      if (name && !ring) label = `Richtung ${name}`;
      if (compass) label += ` (${compass.name})`;
      group = {
        name,
        label,
        arrow: compass?.arrow ?? null,
        order: sector ?? COMPASS.length,
        departures: [],
      };
      groups.set(name, group);
    }
    group.departures.push(d);
  }
  return [...groups.values()].sort(
    (a, b) =>
      a.order - b.order ||
      productRank(a.departures) - productRank(b.departures) ||
      a.name.localeCompare(b.name, "de"),
  );
}

/**
 * Die nächsten „count“ Fahrten, die wirklich fahren. Ausfälle dazwischen bleiben sichtbar,
 * ohne einen Platz zu belegen – höchstens „count“, falls eine Linie ganz ausfällt.
 */
export function nextDepartures(departures: Departure[], count: number): Departure[] {
  const shown: Departure[] = [];
  let running = 0;
  let cancelled = 0;
  for (const d of departures) {
    if (running === count) break;
    if (!d.cancelled) running++;
    else if (++cancelled > count) continue;
    shown.push(d);
  }
  return shown;
}

function departureTime(d: Departure): number | null {
  const iso = d.when ?? d.plannedWhen;
  return iso ? new Date(iso).getTime() : null;
}

/** Seit über einer Minute weg – relevant, wenn die Daten gerade nicht aktualisiert werden. */
export function hasDeparted(d: Departure, now: number): boolean {
  const time = departureTime(d);
  return time !== null && time < now - 60_000;
}

export function departureLabel(d: Departure, now: number): string {
  const time = departureTime(d);
  if (time === null) return "–";
  const hhmm = new Date(time).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (d.cancelled) return hhmm;
  const diff = Math.round((time - now) / 60_000);
  if (diff <= 0) return `jetzt · ${hhmm}`;
  if (diff < 60) return `${diff} Min · ${hhmm}`;
  return hhmm;
}

/**
 * Live-Abfahrten gibt es nur für HAFAS-IDs (900xxxxxx). Haltestellen aus dem OSM-Fallback
 * („osm-…“) und VBB-Haltestellen ohne HAFAS-ID („vbb-…“) haben keine.
 */
export function hasLiveDepartures(stopId: string): boolean {
  return /^9\d{8}$/.test(stopId);
}

type DepartureHost = "bvg" | "vbb";

async function departuresFrom(
  host: DepartureHost,
  stopId: string,
  products: Product[],
  timeout: number,
  signal?: AbortSignal,
): Promise<Departure[]> {
  // Schon die Schnittstelle filtert, sonst verdrängen andere Verkehrsmittel die gesuchten
  const filter = products.length
    ? PRODUCTS.map((p) => `&${p}=${products.includes(p)}`).join("")
    : "";
  const url =
    `https://v6.${host}.transport.rest/stops/${encodeURIComponent(stopId)}/departures` +
    `?duration=45&results=60&pretty=false${filter}`;
  try {
    return parseDepartures(await fetchJson(url, { signal, timeout }));
  } catch (e) {
    // 4xx betrifft nur diese Anfrage (z. B. unbekannte ID), nicht die ganze Schnittstelle.
    const outage = !(e instanceof HttpError && e.status < 500);
    if (host === "bvg" && outage && !isAbortError(e)) markBvgUnavailable();
    throw e;
  }
}

/**
 * Abfahrten von der BVG, bei Fehler oder Timeout vom VBB (gleiche IDs, gleiches Format).
 * War die BVG gerade erst nicht erreichbar, kommt der VBB zuerst dran.
 * Ohne „products“ kommen alle Verkehrsmittel.
 */
export async function getDepartures(
  stopId: string,
  signal?: AbortSignal,
  products: Product[] = [],
): Promise<Departure[]> {
  if (!hasLiveDepartures(stopId)) return [];
  const [first, second]: DepartureHost[] = bvgCoolingDown() ? ["vbb", "bvg"] : ["bvg", "vbb"];
  try {
    return await departuresFrom(first, stopId, products, BVG_TIMEOUT_MS, signal);
  } catch (e) {
    if (isAbortError(e)) throw e;
    return departuresFrom(second, stopId, products, 8000, signal);
  }
}
