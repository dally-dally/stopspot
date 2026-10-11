import type { Product } from "./types";

/**
 * Einbuchstabige Codes für die kompakte Haltestellen-Datei (src/data/stops-berlin.json).
 * Wird vom Generator-Script und von der App genutzt – daher ohne Laufzeit-Imports.
 */
export const PRODUCT_CODES = {
  subway: "U",
  suburban: "S",
  tram: "T",
  bus: "B",
  regional: "R",
  express: "E",
  ferry: "F",
} as const satisfies Record<Product, string>;

export const PRODUCT_BY_CODE = Object.fromEntries(
  Object.entries(PRODUCT_CODES).map(([product, code]) => [code, product]),
) as Record<string, Product>;
