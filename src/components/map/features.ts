import type { Feature as GeoFeature, FeatureCollection, Geometry } from "geojson";
import type { LineView } from "../../hooks/useLine";
import { shortDestination } from "../../lib/departures";

export type Feature = GeoFeature<Geometry, Record<string, unknown>>;

export const collection = (features: Feature[]): FeatureCollection => ({
  type: "FeatureCollection",
  features,
});

/** Course and stops of a line, split at the boarding stop. */
export function lineFeatures({
  trip,
  boarding,
  color,
}: Pick<LineView, "trip" | "boarding" | "color">) {
  if (!trip) return { path: collection([]), stops: collection([]) };
  const split = trip.stops[boarding].pathIndex;
  const segment = (coordinates: [number, number][], passed: boolean): Feature[] =>
    coordinates.length < 2
      ? []
      : [{ type: "Feature", geometry: { type: "LineString", coordinates }, properties: { color, passed } }];
  return {
    path: collection([
      ...segment(trip.path.slice(0, split + 1), true),
      ...segment(trip.path.slice(split), false),
    ]),
    stops: collection(
      trip.stops.map((s, i) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [s.lon, s.lat] },
        properties: {
          name: shortDestination(s.name),
          color,
          passed: i < boarding,
          here: i === boarding,
          // Labels: boarding stop and both ends win where they collide
          sort: i === boarding ? 0 : i === 0 || i === trip.stops.length - 1 ? 1 : 2,
        },
      })),
    ),
  };
}
