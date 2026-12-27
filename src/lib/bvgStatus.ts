/** How long to wait for the BVG API before using the fallback source. */
export const BVG_TIMEOUT_MS = 3000;

/**
 * How long the BVG API is skipped after an error, so that not every request waits for the
 * timeout again. Shared by stops and departures. Kept in sessionStorage to survive a reload.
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
    // sessionStorage unavailable (e.g. private mode) – keep it in memory only
  }
  return Date.now() < bvgUnavailableUntil;
}

export function markBvgUnavailable() {
  bvgUnavailableUntil = Date.now() + BVG_COOLDOWN_MS;
  try {
    sessionStorage.setItem(BVG_COOLDOWN_KEY, String(bvgUnavailableUntil));
  } catch {
    // see above
  }
}
