import { useCallback, useSyncExternalStore } from "react";

/** Returns the correct value on the very first render, so that the layout does not jump. */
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
/** Phone in landscape: little height, hence a side panel instead of the bottom sheet. */
export const PHONE_LANDSCAPE_QUERY = "(orientation: landscape) and (max-height: 540px)";
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export function prefersReducedMotion(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}
