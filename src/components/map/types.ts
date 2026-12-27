import type { GeoPoint, Place, Route, Stop } from "../../lib/types";

export const BERLIN: GeoPoint = { lat: 52.5208, lon: 13.4095 };

/** Minimum size of the tap area on touch devices (the icon stays the same size). */
export const TOUCH_TARGET = 44;

export interface MapInsets {
  /** Area covered by UI at the bottom or left edge (px). */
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
  /** Mobile: larger tap areas, no zoom buttons (pinch), attribution outside if needed. */
  touch?: boolean;
  showAttribution?: boolean;
}
