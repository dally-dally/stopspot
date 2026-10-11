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
    }),
  );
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
