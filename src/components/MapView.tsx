import { lazy, Suspense } from "react";
import type { MapViewProps } from "./map/types";
import { MAPLIBRE_ATTRIBUTION } from "./map/attribution";

export type { MapInsets } from "./map/types";

/** MapLibre is large and only loaded on demand. */
const Engine = lazy(() => import("./map/MapLibreMap"));

export default function MapView(props: MapViewProps) {
  return (
    <Suspense fallback={<div className="h-full w-full bg-slate-200" />}>
      <Engine {...props} />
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
        __html: MAPLIBRE_ATTRIBUTION,
      }}
    />
  );
}
