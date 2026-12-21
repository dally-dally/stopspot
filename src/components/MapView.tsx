import { lazy, Suspense } from "react";
import type { MapViewProps } from "./map/types";
import { MAPLIBRE_ATTRIBUTION } from "./map/attribution";

export type { MapInsets } from "./map/types";

/** MapLibre ist groß und wird erst bei Bedarf geladen. */
const Engine = lazy(() => import("./map/MapLibreMap"));

export default function MapView(props: MapViewProps) {
  return (
    <Suspense fallback={<div className="h-full w-full bg-slate-200" />}>
      <Engine {...props} />
    </Suspense>
  );
}

/** Kartennachweis außerhalb der Karte, wenn UI den unteren Rand verdeckt. */
export function MapAttribution({ className }: { className?: string }) {
  return (
    <p
      className={className}
      // statischer String aus diesem Modul
      dangerouslySetInnerHTML={{
        __html: MAPLIBRE_ATTRIBUTION,
      }}
    />
  );
}
