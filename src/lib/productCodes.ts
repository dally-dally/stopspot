import type { Product } from "./types";

/**
 * One-letter codes for the compact stops file (src/data/stops-berlin.json).
 * Used by both the generator script and the app – hence no runtime imports.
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
