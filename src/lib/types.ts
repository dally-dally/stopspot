/** Zugleich die Anzeige- und Sortierreihenfolge */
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

export interface Departure {
  line: string;
  product: Product | null;
  direction: string;
  /** Endstation, falls die Schnittstelle sie mitliefert */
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
