/** Also defines the display and sort order */
export const PRODUCTS = [
  "subway",
  "suburban",
  "tram",
  "bus",
  "regional",
  "express",
  "ferry",
] as const;

export type Product = (typeof PRODUCTS)[number];

export function isProduct(value: unknown): value is Product {
  return typeof value === "string" && (PRODUCTS as readonly string[]).includes(value);
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface Place extends GeoPoint {
  id: string;
  label: string;
  short: string;
}

export interface Stop extends GeoPoint {
  id: string;
  name: string;
  distance: number;
  products: Product[];
  lines: string[];
}

export type StopSource = "bvg" | "vbb" | "osm";

/** Which of the two transport.rest instances answered; trip IDs are only valid there. */
export type DepartureHost = "bvg" | "vbb";

export interface TripRef {
  id: string;
  host: DepartureHost;
  /** Platform or pole the departure leaves from; at interchanges not the selected stop */
  boardingId: string | null;
}

export interface TripStop extends GeoPoint {
  id: string;
  name: string;
  /** Arrival, or departure at the first stop */
  when: string | null;
  /** Live departure; null if there is none, e.g. at the last stop or if it is cancelled */
  departure: string | null;
  plannedDeparture: string | null;
  cancelled: boolean;
  /** Index of the stop in the path of the trip */
  pathIndex: number;
}

export interface Trip {
  stops: TripStop[];
  /** Course of the line as [lon, lat] */
  path: [number, number][];
  cancelled: boolean;
}

export interface Departure {
  /** null if the API gives no way to look up the trip */
  trip: TripRef | null;
  line: string;
  product: Product | null;
  direction: string;
  /** Terminus, if the API provides it */
  destination: GeoPoint | null;
  when: string | null;
  plannedWhen: string | null;
  delay: number | null;
  platform: string | null;
  cancelled: boolean;
}

export interface Route {
  coords: [number, number][];
  distance: number;
  duration: number;
  fallback: boolean;
}
