import { useCallback, useSyncExternalStore } from "react";

/** Liefert schon beim ersten Rendern den richtigen Wert, damit das Layout nicht springt. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

export const DESKTOP_QUERY = "(min-width: 1024px)";
/** Handy quer: wenig Höhe, daher Seitenpanel statt Bottom Sheet. */
export const PHONE_LANDSCAPE_QUERY = "(orientation: landscape) and (max-height: 540px)";
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function prefersReducedMotion(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}
