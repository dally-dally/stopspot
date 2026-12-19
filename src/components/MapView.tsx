import { lazy, Suspense } from "react";
import type { MapViewProps } from "./map/types";
import { LEAFLET_TILES, MAPLIBRE_ATTRIBUTION, MAP_ENGINE as ENGINE } from "./map/attribution";

export type { MapInsets } from "./map/types";

/** Beide Karten werden erst bei Bedarf geladen. */
const Engine = lazy(() =>
  ENGINE === "leaflet" ? import("./map/LeafletMap") : import("./map/MapLibreMap"),
);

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
        __html: ENGINE === "leaflet" ? LEAFLET_TILES.attribution : MAPLIBRE_ATTRIBUTION,
      }}
    />
  );
}
