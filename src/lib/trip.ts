import { markBvgUnavailable } from "./bvgStatus";
import { haversine } from "./geo";
import { fetchJson, HttpError, isAbortError } from "./http";
import type { Departure, GeoPoint, Trip, TripRef, TripStop } from "./types";

interface ApiStopover {
  stop?: { id?: string; name?: string; location?: { latitude?: number; longitude?: number } };
  arrival?: string | null;
  plannedArrival?: string | null;
  departure?: string | null;
  plannedDeparture?: string | null;
  cancelled?: boolean;
}

interface ApiPoint {
  properties?: { id?: string };
  geometry?: { coordinates?: number[] };
}

export interface ApiTrip {
  stopovers?: ApiStopover[];
  polyline?: { features?: ApiPoint[] };
  cancelled?: boolean;
}

export function parseTrip(data: ApiTrip | { trip?: ApiTrip }): Trip {
  const trip: ApiTrip = ("trip" in data ? data.trip : (data as ApiTrip)) ?? {};
  const cancelled = trip.cancelled === true;
  const stops: TripStop[] = [];
  for (const s of trip.stopovers ?? []) {
    const { latitude: lat, longitude: lon } = s.stop?.location ?? {};
    if (lat == null || lon == null) continue;
    stops.push({
      id: s.stop?.id ?? "",
      name: s.stop?.name ?? "?",
      lat,
      lon,
      when:
        s.arrival ?? s.plannedArrival ?? s.departure ?? s.plannedDeparture ?? null,
      departure: s.departure ?? null,
      plannedDeparture: s.plannedDeparture ?? null,
      cancelled: s.cancelled === true,
      pathIndex: 0,
    });
  }

  const points = (trip.polyline?.features ?? []).filter(
    (f) => (f.geometry?.coordinates?.length ?? 0) >= 2,
  );
  const path = points.map((f): [number, number] => {
    const [lon, lat] = f.geometry!.coordinates!;
    return [lon, lat];
  });

  // Stops are marked in the path, in travel order. Searching forward only keeps loops apart.
  let from = 0;
  for (const stop of stops) {
    const i = points.findIndex((f, at) => at >= from && f.properties?.id === stop.id);
    if (i >= 0) {
      stop.pathIndex = i;
      from = i + 1;
    } else {
      stop.pathIndex = Math.max(0, from - 1);
    }
  }

  // Without a course of the line, connect the stops
  if (path.length < 2) {
    return {
      stops: stops.map((s, i) => ({ ...s, pathIndex: i })),
      path: stops.map((s) => [s.lon, s.lat]),
      cancelled,
    };
  }
  return { stops, path, cancelled };
}

/**
 * Index of the stop where the departure is boarded. The planned time tells apart trips that
 * serve a stop twice (ring line, loops). Falls back to the stop closest to "near".
 */
export function boardingIndex(
  stops: TripStop[],
  boardingId: string | null,
  plannedWhen: string | null,
  near: GeoPoint,
): number {
  const time = (iso: string | null) => (iso ? new Date(iso).getTime() : NaN);
  const exact = stops.findIndex(
    (s) => s.id === boardingId && time(s.plannedDeparture) === time(plannedWhen),
  );
  if (exact >= 0) return exact;
  const byId = stops.findIndex((s) => s.id === boardingId);
  if (byId >= 0) return byId;
  let best = 0;
  for (let i = 1; i < stops.length; i++) {
    if (haversine(near, stops[i]) < haversine(near, stops[best])) best = i;
  }
  return best;
}

/**
 * Departure time and cancellation at the boarding stop. The trip is refreshed while it is shown,
 * the departure is as old as the click on it and only fills the gaps.
 */
export function boardingStatus(
  departure: Pick<Departure, "when" | "plannedWhen" | "cancelled">,
  trip: Trip | null,
  boarding: number,
): { when: string | null; cancelled: boolean } {
  const stop = trip?.stops[boarding];
  if (!trip || !stop) {
    return { when: departure.when ?? departure.plannedWhen, cancelled: departure.cancelled };
  }
  return {
    when: stop.departure ?? stop.plannedDeparture ?? departure.when ?? departure.plannedWhen,
    // A stop also counts as cancelled if only the arrival is; with a live departure it is served.
    cancelled: trip.cancelled || (!stop.departure && (stop.cancelled || departure.cancelled)),
  };
}

/** Only the instance that listed the departure knows its trip ID, so there is no fallback. */
export async function getTrip(ref: TripRef, signal?: AbortSignal): Promise<Trip> {
  const url =
    `https://v6.${ref.host}.transport.rest/trips/${encodeURIComponent(ref.id)}` +
    `?stopovers=true&polyline=true&pretty=false`;
  try {
    const trip = parseTrip(await fetchJson(url, { signal, timeout: 10_000 }));
    if (trip.stops.length === 0) throw new Error("Fahrt ohne Halte");
    return trip;
  } catch (e) {
    const outage = e instanceof HttpError && e.status >= 500;
    if (ref.host === "bvg" && outage && !isAbortError(e)) markBvgUnavailable();
    throw e;
  }
}
