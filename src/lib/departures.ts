import { BVG_TIMEOUT_MS, bvgCoolingDown, markBvgUnavailable } from "./bvgStatus";
import { bearing, haversine } from "./geo";
import { fetchJson, HttpError, isAbortError } from "./http";
import {
  isProduct,
  PRODUCTS,
  type Departure,
  type DepartureHost,
  type GeoPoint,
  type Product,
} from "./types";

export interface BvgDeparture {
  tripId?: string;
  stop?: { id?: string };
  line?: { name?: string; product?: string };
  direction?: string;
  destination?: { name?: string; location?: { latitude?: number; longitude?: number } };
  when?: string | null;
  plannedWhen?: string | null;
  delay?: number | null;
  platform?: string | null;
  /** Trip is cancelled; "when" is null then, "plannedWhen" stays set */
  cancelled?: boolean;
}

export function parseDepartures(
  data: BvgDeparture[] | { departures?: BvgDeparture[] },
  host: DepartureHost = "bvg",
) {
  const list = Array.isArray(data) ? data : (data.departures ?? []);
  return list.map((d): Departure => {
    const { latitude: lat, longitude: lon } = d.destination?.location ?? {};
    return {
      trip: d.tripId ? { id: d.tripId, host, boardingId: d.stop?.id ?? null } : null,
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

/** Any closer, and the terminus is practically the stop itself (loop trip). */
const MIN_COMPASS_DISTANCE_M = 150;

const VIA = /\s+via\s+(.+)$/;

/** "S+U Zoologischer Garten via Reichstag" → "Reichstag" */
export function viaStop(direction: string): string | null {
  return VIA.exec(direction)?.[1] ?? null;
}

/**
 * "S+U Alexanderplatz Bhf (Berlin) [Gleis 1-8]" → "Alexanderplatz", "Nauen, Bahnhof" → "Nauen".
 * "via …" is dropped, so that all trips to the same destination end up in one group.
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

/** Rank of the product by its order in PRODUCTS: U, S, tram, bus, … */
function productRank(departures: Departure[]): number {
  return Math.min(
    ...departures.map((d) => (d.product ? PRODUCTS.indexOf(d.product) : PRODUCTS.length)),
  );
}

/**
 * One group per destination, labeled with its compass direction (as the crow flies from the
 * stop). Sorted clockwise from north, within the same direction by product, then by name;
 * each group keeps the chronological order.
 * Loop trips end at the stop itself and therefore have no compass direction.
 * The arrow is separate from the text, so that screen readers do not read it out.
 */
export function groupByDestination(departures: Departure[], from: GeoPoint) {
  const groups = new Map<
    string,
    { name: string; label: string; arrow: string | null; order: number; departures: Departure[] }
  >();
  for (const d of departures) {
    // The "terminus" of the ring line is an arbitrary point on the ring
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
 * The next "count" trips that actually run. Cancelled trips in between stay visible without
 * using up a slot – at most "count" of them, in case a whole line is cancelled.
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

/** Like the filter of the API: without "products", all departures are returned. */
export function filterByProducts(departures: Departure[], products: Product[]): Departure[] {
  if (products.length === 0) return departures;
  return departures.filter((d) => d.product !== null && products.includes(d.product));
}

/** The known products plus those of the departures, in display order. */
export function addProducts(known: Product[], departures: Departure[]): Product[] {
  return PRODUCTS.filter((p) => known.includes(p) || departures.some((d) => d.product === p));
}

function departureTime(d: Departure): number | null {
  const iso = d.when ?? d.plannedWhen;
  return iso ? new Date(iso).getTime() : null;
}

/** Left more than a minute ago – relevant when the data is currently not being refreshed. */
export function hasDeparted(d: Departure, now: number): boolean {
  const time = departureTime(d);
  return time !== null && time < now - 60_000;
}

/**
 * Clock time and minutes until departure, shown in separate columns. There is no countdown for
 * cancelled trips and from an hour ahead, where the clock time says more.
 */
export function departureTimes(d: Departure, now: number) {
  const time = departureTime(d);
  if (time === null) return { clock: "–", countdown: null };
  const clock = new Date(time).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const diff = Math.round((time - now) / 60_000);
  let countdown: string | null = null;
  if (!d.cancelled && diff < 60) countdown = diff <= 0 ? "jetzt" : `${diff} Min`;
  return { clock, countdown };
}

/**
 * Live departures only exist for HAFAS IDs (900xxxxxx). Stops from the OSM fallback
 * ("osm-…") and VBB stops without a HAFAS ID ("vbb-…") have none.
 */
export function hasLiveDepartures(stopId: string): boolean {
  return /^9\d{8}$/.test(stopId);
}

async function departuresFrom(
  host: DepartureHost,
  stopId: string,
  products: Product[],
  timeout: number,
  signal?: AbortSignal,
): Promise<Departure[]> {
  // Let the API do the filtering, otherwise other products crowd out the requested ones
  const filter = products.length
    ? PRODUCTS.map((p) => `&${p}=${products.includes(p)}`).join("")
    : "";
  const url =
    `https://v6.${host}.transport.rest/stops/${encodeURIComponent(stopId)}/departures` +
    `?duration=45&results=60&pretty=false${filter}`;
  try {
    return parseDepartures(await fetchJson(url, { signal, timeout }), host);
  } catch (e) {
    // 4xx only concerns this request (e.g. an unknown ID), not the whole API.
    const outage = !(e instanceof HttpError && e.status < 500);
    if (host === "bvg" && outage && !isAbortError(e)) markBvgUnavailable();
    throw e;
  }
}

/**
 * Departures from BVG, or from VBB on error or timeout (same IDs, same format).
 * If BVG was unavailable just now, VBB is asked first.
 * Without "products", all products are returned.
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
