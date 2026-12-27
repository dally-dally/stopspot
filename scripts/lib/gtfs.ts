import { haversine } from "../../src/lib/geo.ts";
import type { GeoPoint, Product } from "../../src/lib/types.ts";

/** Parses a CSV line in GTFS format (fields optionally in "…", "" as escape). */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i <= line.length) {
    if (line[i] === '"') {
      let value = "";
      i++;
      while (i < line.length) {
        if (line[i] === '"') {
          if (line[i + 1] === '"') {
            value += '"';
            i += 2;
          } else {
            i++;
            break;
          }
        } else {
          value += line[i++];
        }
      }
      out.push(value);
      i++; // comma
    } else {
      const end = line.indexOf(",", i);
      const stop = end === -1 ? line.length : end;
      out.push(line.slice(i, stop));
      i = stop + 1;
    }
  }
  return out;
}

const EXPRESS = /^(ICE|IC|EC|ECE|FLX|NJ|EN|RJX?)\b/;

/** GTFS route_type (incl. extended types) → product. */
export function productForRoute(routeType: number, shortName: string): Product | null {
  if (routeType === 109) return "suburban";
  if (routeType === 1 || (routeType >= 400 && routeType < 500)) return "subway";
  if (routeType === 0 || (routeType >= 900 && routeType < 1000)) return "tram";
  if (routeType === 3 || routeType === 11 || (routeType >= 700 && routeType < 900)) return "bus";
  if (routeType === 4 || (routeType >= 1000 && routeType < 1100) || routeType === 1200) return "ferry";
  if (routeType === 2 || (routeType >= 100 && routeType < 200)) {
    return EXPRESS.test(shortName) ? "express" : "regional";
  }
  return null;
}

/**
 * Grouping key of a stop from its DHID: "de:11000:900100003::2" → "900100003".
 * Platforms, poles and the station itself thus end up in the same group.
 */
export function stationKey(stopId: string): string | null {
  return /^[a-z]{2}:\d+:(\d+)/.exec(stopId)?.[1] ?? null;
}

/**
 * Removes the redundant city suffix: "S+U Alexanderplatz Bhf (Berlin)" → "S+U Alexanderplatz Bhf",
 * "Berlin, Kleiner Stern" → "Kleiner Stern".
 */
export function displayName(name: string): string {
  return name.replace(/\s*\(Berlin\)/, "").replace(/^Berlin,\s*/, "");
}

/** Platforms without a DHID are assigned to a station of the same name within this radius. */
const ORPHAN_MATCH_DISTANCE = 300;

/**
 * Some platforms have no DHID (e.g. "000309953001"). If there is a station of the same name
 * nearby, they belong to it; otherwise they are a stop of their own (returns null).
 */
export function matchOrphan(
  orphan: GeoPoint & { name: string },
  stations: Iterable<GeoPoint & { key: string; name: string }>,
): string | null {
  let best: { key: string; distance: number } | null = null;
  for (const s of stations) {
    if (s.name !== orphan.name) continue;
    const distance = haversine(orphan, s);
    if (distance <= ORPHAN_MATCH_DISTANCE && (!best || distance < best.distance))
      best = { key: s.key, distance };
  }
  return best?.key ?? null;
}

/**
 * Rail replacement service appears in the feed as a bus line with the name of the replaced line
 * ("U2", "M1", "RE1") at the same agency. Returns the route IDs of these buses.
 */
export function replacementRoutes(
  routes: { id: string; agency: string; name: string; product: Product }[],
): Set<string> {
  const nonBus = new Set(
    routes.filter((r) => r.product !== "bus").map((r) => `${r.agency}|${r.name}`),
  );
  return new Set(
    routes.filter((r) => r.product === "bus" && nonBus.has(`${r.agency}|${r.name}`)).map((r) => r.id),
  );
}

export interface GtfsRoute {
  id: string;
  agency: string;
  name: string;
  product: Product;
}

/** From this many stop events in the timetable period, a replacement service counts as long-term. */
export const MIN_SEV_STOPS = 100;

/**
 * Lines of a station with their number of stop events. A replacement bus is only shown if the
 * replaced line does not currently stop here and the bus runs for longer (a closed section like
 * the U6 to Alt-Tegel) – then as "SEV U6". If the real line does stop, the bus would be a
 * confusing duplicate ("U2" as a bus at Alexanderplatz); single weekends fall below
 * MIN_SEV_STOPS.
 */
export function stationLines(
  routes: { route: GtfsRoute; stops: number }[],
  replacements: Set<string>,
): { name: string; product: Product }[] {
  const regular = routes.filter((r) => !replacements.has(r.route.id)).map((r) => r.route);
  const served = new Set(regular.map((r) => `${r.agency}|${r.name}`));
  const sev = new Map<string, number>();
  for (const { route, stops } of routes) {
    if (!replacements.has(route.id) || served.has(`${route.agency}|${route.name}`)) continue;
    sev.set(route.name, (sev.get(route.name) ?? 0) + stops);
  }
  return [
    ...regular.map(({ name, product }) => ({ name, product })),
    ...[...sev]
      .filter(([, stops]) => stops >= MIN_SEV_STOPS)
      .map(([name]) => ({ name: `SEV ${name}`, product: "bus" as const })),
  ];
}

/** Only 900… numbers are HAFAS IDs for which the BVG API returns departures. */
export function isHafasId(key: string): boolean {
  return /^9\d{8}$/.test(key);
}

const PRODUCT_RANK: Record<Product, number> = {
  subway: 0,
  suburban: 1,
  tram: 2,
  bus: 3,
  regional: 4,
  express: 5,
  ferry: 6,
};

/** Sorts lines as on BVG signs: U, S, tram, bus …, M/X before numbers, natural order (M10 < M19 < X9 < 100). */
export function sortLines(lines: { name: string; product: Product }[]): string[] {
  const collator = new Intl.Collator("de", { numeric: true });
  const unique = new Map<string, Product>();
  for (const l of lines) if (l.name && !unique.has(l.name)) unique.set(l.name, l.product);
  return [...unique]
    .sort(
      ([a, pa], [b, pb]) =>
        PRODUCT_RANK[pa] - PRODUCT_RANK[pb] ||
        // Metro/express lines (M…, X…) before plain numbers
        Number(/^\d/.test(a)) - Number(/^\d/.test(b)) ||
        collator.compare(a, b),
    )
    .map(([name]) => name);
}
