import { fetchJson } from "./http";
import { isProduct, type Departure } from "./types";

export interface BvgDeparture {
  line?: { name?: string; product?: string };
  direction?: string;
  destination?: { name?: string };
  when?: string | null;
  plannedWhen?: string | null;
  delay?: number | null;
  platform?: string | null;
  /** Fahrt fällt aus; „when“ ist dann null, „plannedWhen“ bleibt gesetzt */
  cancelled?: boolean;
}

export function parseDepartures(data: BvgDeparture[] | { departures?: BvgDeparture[] }) {
  const list = Array.isArray(data) ? data : (data.departures ?? []);
  return list.map(
    (d): Departure => ({
      line: d.line?.name ?? "?",
      product: isProduct(d.line?.product) ? d.line.product : null,
      direction: d.direction ?? d.destination?.name ?? "",
      when: d.when ?? null,
      plannedWhen: d.plannedWhen ?? null,
      delay: typeof d.delay === "number" ? Math.round(d.delay / 60) : null,
      platform: d.platform ?? null,
      cancelled: d.cancelled === true,
    }),
  );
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

export async function getDepartures(stopId: string, signal?: AbortSignal): Promise<Departure[]> {
  if (!hasLiveDepartures(stopId)) return [];
  const url =
    `https://v6.bvg.transport.rest/stops/${encodeURIComponent(stopId)}/departures` +
    `?duration=45&results=12&pretty=false`;
  return parseDepartures(await fetchJson(url, { signal, timeout: 8000 }));
}
