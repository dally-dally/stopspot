import { lazy, Suspense } from "react";
import type { MapViewProps } from "./map/types";
import { MAP_ATTRIBUTION } from "./map/attribution";

/** MapLibre is large and only loaded on demand. */
const MapCanvas = lazy(() => import("./map/MapCanvas"));

export default function MapView(props: MapViewProps) {
  return (
    <Suspense fallback={<div className="h-full w-full bg-slate-200" />}>
      <MapCanvas {...props} />
    </Suspense>
  );
}

/** Map attribution outside the map, for when UI covers the bottom edge. */
export function MapAttribution({ className }: { className?: string }) {
  return (
    <p
      className={className}
      // static string from this module
      dangerouslySetInnerHTML={{
        __html: MAP_ATTRIBUTION,
      }}
    />
  );
}
