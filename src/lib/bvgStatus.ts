/** So lange wird auf die BVG-Schnittstelle gewartet, danach gilt die Ersatzquelle. */
export const BVG_TIMEOUT_MS = 3000;

/**
 * Nach einem Fehler wird die BVG-Schnittstelle so lange übersprungen, damit nicht jede
 * Anfrage erneut auf den Timeout wartet. Gilt gemeinsam für Haltestellen und Abfahrten.
 * In sessionStorage, damit es einen Reload übersteht.
 */
const BVG_COOLDOWN_MS = 2 * 60_000;
const BVG_COOLDOWN_KEY = "bvg-unavailable-until";
let bvgUnavailableUntil = 0;

export function bvgCoolingDown(): boolean {
  try {
    bvgUnavailableUntil = Math.max(
      bvgUnavailableUntil,
      Number(sessionStorage.getItem(BVG_COOLDOWN_KEY)) || 0,
    );
  } catch {
    // sessionStorage nicht verfügbar (z. B. privater Modus) – nur im Speicher merken
  }
  return Date.now() < bvgUnavailableUntil;
}

export function markBvgUnavailable() {
  bvgUnavailableUntil = Date.now() + BVG_COOLDOWN_MS;
  try {
    sessionStorage.setItem(BVG_COOLDOWN_KEY, String(bvgUnavailableUntil));
  } catch {
    // siehe oben
  }
}
