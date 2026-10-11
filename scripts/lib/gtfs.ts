import { haversine } from "../../src/lib/geo.ts";
import type { GeoPoint, Product } from "../../src/lib/types.ts";

/** Parst eine CSV-Zeile im GTFS-Format (Felder optional in "…", "" als Escape). */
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
      i++; // Komma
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

/** GTFS route_type (inkl. erweiterter Typen) → Verkehrsmittel. */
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
 * Gruppierungsschlüssel einer Haltestelle aus der DHID: "de:11000:900100003::2" → "900100003".
 * Bahnsteige, Masten und die Station selbst landen so in derselben Gruppe.
 */
export function stationKey(stopId: string): string | null {
  return /^[a-z]{2}:\d+:(\d+)/.exec(stopId)?.[1] ?? null;
}

/**
 * Entfernt den redundanten Ortszusatz: "S+U Alexanderplatz Bhf (Berlin)" → "S+U Alexanderplatz Bhf",
 * "Berlin, Kleiner Stern" → "Kleiner Stern".
 */
export function displayName(name: string): string {
  return name.replace(/\s*\(Berlin\)/, "").replace(/^Berlin,\s*/, "");
}

/** Steige ohne DHID werden einer gleichnamigen Station in diesem Umkreis zugeordnet. */
const ORPHAN_MATCH_DISTANCE = 300;

/**
 * Einige Steige haben keine DHID (z. B. "000309953001"). Gibt es eine gleichnamige Station
 * in der Nähe, gehören sie dazu; sonst sind sie eine eigene Haltestelle (Rückgabe null).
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
 * Schienenersatzverkehr steht im Feed als Buslinie mit dem Namen der ersetzten Linie
 * („U2“, „M1“, „RE1“) beim selben Unternehmen. Gibt die Route-IDs dieser Busse zurück.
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

/** Ab so vielen Halten im Fahrplanzeitraum gilt ein Ersatzverkehr als länger andauernd. */
export const MIN_SEV_STOPS = 100;

/**
 * Linien einer Station mit Anzahl der Halte. Ein Ersatzbus wird nur gezeigt, wenn die
 * ersetzte Linie hier gerade nicht hält und er länger fährt (gesperrter Abschnitt wie
 * die U6 nach Alt-Tegel) – dann als „SEV U6“. Hält die echte Linie, wäre er ein
 * verwirrendes Duplikat („U2“ als Bus am Alexanderplatz); einzelne Wochenenden fallen
 * unter MIN_SEV_STOPS.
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

/** Nur 900er-Nummern sind HAFAS-IDs, mit denen die BVG-API Abfahrten liefert. */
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

/** Sortiert Linien wie auf BVG-Schildern: U, S, Tram, Bus …, innerhalb M/X vor Nummern, natürlich (M10 < M19 < X9 < 100). */
export function sortLines(lines: { name: string; product: Product }[]): string[] {
  const collator = new Intl.Collator("de", { numeric: true });
  const unique = new Map<string, Product>();
  for (const l of lines) if (l.name && !unique.has(l.name)) unique.set(l.name, l.product);
  return [...unique]
    .sort(
      ([a, pa], [b, pb]) =>
        PRODUCT_RANK[pa] - PRODUCT_RANK[pb] ||
        // Metro-/Expresslinien (M…, X…) vor reinen Nummern
        Number(/^\d/.test(a)) - Number(/^\d/.test(b)) ||
        collator.compare(a, b),
    )
    .map(([name]) => name);
}
