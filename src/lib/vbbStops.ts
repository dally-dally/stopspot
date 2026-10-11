import { haversine } from "./geo";
import { PRODUCT_BY_CODE } from "./productCodes";
import type { GeoPoint, Stop } from "./types";

/** [id, name, lat, lon, Verkehrsmittel-Codes, Linien mit "|"] – erzeugt von scripts/build-stops.ts */
export type VbbStopRow = [string, string, number, number, string, string];

export interface VbbStopsFile {
  generated: string;
  source: string;
  stops: VbbStopRow[];
}

const MAX_LINES = 14;

let pending: Promise<VbbStopsFile> | null = null;

/**
 * Lädt die Haltestellen-Datei (eigener Chunk, ~90 KB gzip) einmalig. Schlägt das fehl,
 * wird beim nächsten Aufruf neu versucht.
 */
export function loadVbbStops(): Promise<VbbStopsFile> {
  pending ??= import("../data/stops-berlin.json").then(
    (m) => m.default as unknown as VbbStopsFile,
    (e) => {
      pending = null;
      throw e;
    },
  );
  return pending;
}

export function nearbyVbbStops(
  rows: VbbStopRow[],
  center: GeoPoint,
  radius: number,
  max: number,
): Stop[] {
  const out: Stop[] = [];
  for (const [id, name, lat, lon, codes, lines] of rows) {
    const distance = haversine(center, { lat, lon });
    if (distance > radius) continue;
    out.push({
      id,
      name,
      lat,
      lon,
      distance,
      products: [...codes].map((c) => PRODUCT_BY_CODE[c]).filter(Boolean),
      lines: lines ? lines.split("|").slice(0, MAX_LINES) : [],
    });
  }
  return out.sort((a, b) => a.distance - b.distance).slice(0, max);
}
