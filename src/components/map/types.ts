import type { GeoPoint, Place, Route, Stop } from "../../lib/types";

export const BERLIN: GeoPoint = { lat: 52.5208, lon: 13.4095 };

/** Mindestgröße der Tap-Fläche auf Touch-Geräten (das Symbol bleibt gleich groß). */
export const TOUCH_TARGET = 44;

export interface MapInsets {
  /** Von UI verdeckter Bereich am unteren bzw. linken Rand (px). */
  bottom?: number;
  left?: number;
}

export interface MapViewProps {
  origin: Place | null;
  stops: Stop[];
  selected: Stop | null;
  route: Route | null;
  radius: number;
  onSelect: (s: Stop) => void;
  onPick: (p: GeoPoint) => void;
  insets?: MapInsets;
  /** Mobil: größere Tap-Flächen, keine Zoom-Buttons (Pinch), Attribution ggf. außerhalb. */
  touch?: boolean;
  showAttribution?: boolean;
}
