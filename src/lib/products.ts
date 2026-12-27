import { PRODUCTS, type Product } from "./types";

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

/** Offizielle Linienfarben aus dem VBB-Fahrplan (GTFS, routes.txt → route_color). */
const LINE_COLORS: Record<string, string> = {
  S1: "#da6ba2",
  S15: "#da6ba2",
  S2: "#007734",
  S25: "#007734",
  S26: "#007734",
  S3: "#0066ad",
  S41: "#ad5937",
  S42: "#cb6418",
  S46: "#cd9c53",
  S47: "#cd9c53",
  S5: "#eb7405",
  S7: "#816da6",
  S75: "#816da6",
  S8: "#66aa22",
  S85: "#66aa22",
  S9: "#992746",
  U1: "#7dad4c",
  U2: "#da421e",
  U3: "#16683d",
  U4: "#f0d722",
  U5: "#7e5330",
  U6: "#8c6dab",
  U7: "#009bd5",
  U8: "#224f86",
  U9: "#f3791d",
};
/**
 * Schwarze Schrift auf hellen Linienfarben. Laut Fahrplan gilt das nur für U4 und U9, auf den
 * übrigen hätte Weiß aber weniger als 3:1 Kontrast.
 */
const BLACK_TEXT = new Set(["S46", "S47", "S5", "S8", "S85", "U1", "U4", "U9"]);

/**
 * Farben eines Linienschilds: S- und U-Bahn in der Linienfarbe, alles andere nach
 * Verkehrsmittel. Ersatzbusse heißen wie die Bahn („U6“), bleiben aber Bus.
 */
export function lineStyle(line: string, product: Product | null) {
  const rail = product === "subway" || product === "suburban";
  const own = rail ? LINE_COLORS[line] : undefined;
  return {
    backgroundColor: own ?? (product ? PRODUCT_META[product].color : "#64748b"),
    color: own && BLACK_TEXT.has(line) ? "#000" : "#fff",
  };
}

export function primaryProduct(products: Product[]): Product {
  for (const p of PRODUCTS) if (products.includes(p)) return p;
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
