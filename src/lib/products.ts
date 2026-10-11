import type { Product } from "./types";

export const PRODUCT_META: Record<
  Product,
  { label: string; short: string; color: string; symbol: string }
> = {
  subway: { label: "U-Bahn", short: "U", color: "#0a53a8", symbol: "U" },
  suburban: { label: "S-Bahn", short: "S", color: "#128a3c", symbol: "S" },
  tram: { label: "Tram", short: "T", color: "#d2241c", symbol: "T" },
  bus: { label: "Bus", short: "B", color: "#8f1a86", symbol: "B" },
  regional: { label: "Regional", short: "RB", color: "#b11a2b", symbol: "R" },
  express: { label: "Fernverkehr", short: "ICE", color: "#3d4c5c", symbol: "F" },
  ferry: { label: "Fähre", short: "F", color: "#0f7fa6", symbol: "⛴" },
};

export const PRODUCT_ORDER: Product[] = [
  "subway",
  "suburban",
  "tram",
  "bus",
  "regional",
  "express",
  "ferry",
];

export function primaryProduct(products: Product[]): Product {
  for (const p of PRODUCT_ORDER) if (products.includes(p)) return p;
  return "bus";
}

export function formatDistance(m: number): string {
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

export function formatDuration(sec: number): string {
  const min = Math.max(1, Math.round(sec / 60));
  if (min < 60) return `${min} Min`;
  return `${Math.floor(min / 60)} Std ${min % 60} Min`;
}

export function walkMinutes(meters: number): number {
  return Math.max(1, Math.round(meters / 80));
}
