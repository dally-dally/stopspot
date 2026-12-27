import { haversine } from "./geo";
import { fetchJson, isAbortError } from "./http";
import type { GeoPoint, Route } from "./types";

interface OsrmResponse {
  routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
}

export async function getWalkingRoute(
  from: GeoPoint,
  to: GeoPoint,
  signal?: AbortSignal,
): Promise<Route> {
  const coordStr = `${from.lon},${from.lat};${to.lon},${to.lat}`;
  try {
    const data = await fetchJson<OsrmResponse>(
      `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coordStr}` +
        `?overview=full&geometries=geojson`,
      { signal },
    );
    const r = data.routes?.[0];
    if (!r) throw new Error("Keine Route gefunden");
    return {
      coords: r.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
      distance: Math.round(r.distance),
      duration: Math.round(r.duration),
      fallback: false,
    };
  } catch (e) {
    if (isAbortError(e)) throw e;
    // Straight line with a detour factor of 1.25 at 1.35 m/s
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
