import { useEffect, useMemo, useRef } from "react";
import {
  AttributionControl,
  MapContainer,
  TileLayer,
  Marker,
  Polyline,
  Circle,
  useMap,
  useMapEvents,
  Tooltip,
  ZoomControl,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GeoPoint, Place, Route, Stop } from "../../lib/types";
import { PRODUCT_META, primaryProduct } from "../../lib/products";
import { prefersReducedMotion } from "../../hooks/useMediaQuery";
import { LEAFLET_TILES as TILES } from "./attribution";
import { BERLIN, TOUCH_TARGET, type MapInsets, type MapViewProps } from "./types";

if (!import.meta.env.VITE_MAP_API_KEY) {
  console.warn(
    "VITE_MAP_API_KEY ist nicht gesetzt – es werden OSM-Standardkacheln statt CARTO Voyager genutzt. Siehe README.",
  );
}

function stopIcon(stop: Stop, active: boolean, touch: boolean) {
  const p = primaryProduct(stop.products);
  const meta = PRODUCT_META[p];
  const size = active ? 38 : 30;
  const box = touch ? Math.max(size, TOUCH_TARGET) : size;
  return L.divIcon({
    className: "",
    iconSize: [box, box],
    iconAnchor: [box / 2, box / 2],
    html: `<div style="width:${box}px;height:${box}px;display:flex;align-items:center;justify-content:center;"><div style="
        width:${size}px;height:${size}px;border-radius:999px;
        background:${meta.color};color:#fff;
        display:flex;align-items:center;justify-content:center;
        font:700 ${active ? 16 : 13}px/1 ui-sans-serif,system-ui,sans-serif;
        border:${active ? 3 : 2}px solid #fff;
        box-shadow:0 4px 12px rgba(15,23,42,.35);
        transition:all .15s ease;">${meta.symbol}</div></div>`,
  });
}

const originIcon = L.divIcon({
  className: "",
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  html: `<div style="position:relative;width:26px;height:26px;">
      <div class="origin-pulse" style="position:absolute;inset:0;border-radius:999px;background:rgba(37,99,235,.25);animation:pulseRing 2s ease-out infinite;"></div>
      <div style="position:absolute;inset:7px;border-radius:999px;background:#2563eb;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);"></div>
    </div>`,
});

function Controller({
  origin,
  route,
  insets,
}: {
  origin: Place | null;
  route: Route | null;
  insets: MapInsets;
}) {
  const map = useMap();
  const sidePanel = (insets.left ?? 0) > 0;
  // Nur der Wert zum Zeitpunkt des Wechsels zählt – Ziehen am Sheet bewegt die Karte nicht.
  const insetsRef = useRef(insets);
  useEffect(() => {
    insetsRef.current = insets;
  });

  useEffect(() => {
    const { bottom = 0, left = 0 } = insetsRef.current;
    const animate = !prefersReducedMotion();
    if (route && route.coords.length > 1) {
      map.fitBounds(L.latLngBounds(route.coords), {
        paddingTopLeft: [70 + left, 70],
        paddingBottomRight: [70, 70 + bottom],
        maxZoom: 17,
        animate,
      });
    } else if (origin) {
      // Mittelpunkt so verschieben, dass der Startpunkt im sichtbaren Teil der Karte liegt
      const zoom = 15;
      const point = map.project([origin.lat, origin.lon], zoom).add([-left / 2, bottom / 2]);
      const center = map.unproject(point, zoom);
      if (animate) map.flyTo(center, zoom, { duration: 0.9 });
      else map.setView(center, zoom, { animate: false });
    }
    // Seitenpanel kommt/geht beim Drehen → neu einpassen
  }, [map, origin, route, sidePanel]);

  return null;
}

function ClickHandler({ onPick }: { onPick: (p: GeoPoint) => void }) {
  useMapEvents({
    click(e) {
      onPick({ lat: e.latlng.lat, lon: e.latlng.lng });
    },
  });
  return null;
}

/**
 * Bei dicht liegenden Markern überlappen die vergrößerten Tap-Flächen. Gewählt wird daher die
 * Haltestelle, deren Mittelpunkt dem Finger am nächsten liegt.
 */
function nearestStop(e: L.LeafletMouseEvent, stops: Stop[], fallback: Stop): Stop {
  const map = (e.target as L.Marker & { _map?: L.Map })._map;
  if (!map) return fallback;
  // e.containerPoint ist bei Markern deren Position, nicht die des Fingers
  const tap = map.mouseEventToContainerPoint(e.originalEvent);
  let best = fallback;
  let bestDist = Infinity;
  for (const s of stops) {
    const d = map.latLngToContainerPoint([s.lat, s.lon]).distanceTo(tap);
    if (d < bestDist) {
      best = s;
      bestDist = d;
    }
  }
  return bestDist <= TOUCH_TARGET / 2 ? best : fallback;
}

export default function LeafletMap({
  origin,
  stops,
  selected,
  route,
  radius,
  onSelect,
  onPick,
  insets = {},
  touch = false,
  showAttribution = true,
}: MapViewProps) {
  const markers = useMemo(
    () =>
      stops.map((s) => (
        <Marker
          key={s.id}
          position={[s.lat, s.lon]}
          icon={stopIcon(s, selected?.id === s.id, touch)}
          zIndexOffset={selected?.id === s.id ? 1000 : 0}
          eventHandlers={{
            click: (e) => onSelect(touch ? nearestStop(e, stops, s) : s),
          }}
          title={s.name}
        >
          <Tooltip direction="top" offset={[0, -16]} opacity={1}>
            <span className="text-[12px] font-semibold">{s.name}</span>
            <span className="text-[11px] text-slate-500"> · {s.distance} m</span>
          </Tooltip>
        </Marker>
      )),
    [stops, selected, onSelect, touch],
  );

  return (
    <MapContainer
      center={[BERLIN.lat, BERLIN.lon]}
      zoom={12}
      zoomControl={false}
      // als Komponente unten, damit sie sich nach dem Drehen ein-/ausblenden lässt
      attributionControl={false}
      className="h-full w-full bg-slate-200"
      preferCanvas
    >
      <TileLayer url={TILES.url} attribution={TILES.attribution} maxZoom={TILES.maxZoom} />
      {showAttribution && <AttributionControl position="bottomright" />}
      {!touch && <ZoomControl position="bottomright" />}
      <ClickHandler onPick={onPick} />
      {origin && (
        <>
          <Circle
            center={[origin.lat, origin.lon]}
            radius={radius}
            pathOptions={{
              color: "#2563eb",
              weight: 1,
              opacity: 0.5,
              fillColor: "#3b82f6",
              fillOpacity: 0.06,
            }}
          />
          {/* nicht klickbar: Taps gehen an darunterliegende Haltestellen bzw. die Karte */}
          <Marker
            position={[origin.lat, origin.lon]}
            icon={originIcon}
            zIndexOffset={1200}
            interactive={false}
            keyboard={false}
          />
        </>
      )}
      {route && (
        <>
          <Polyline
            positions={route.coords}
            pathOptions={{ color: "#0f172a", weight: 8, opacity: 0.25 }}
          />
          <Polyline
            positions={route.coords}
            pathOptions={{
              color: "#2563eb",
              weight: 5,
              opacity: 0.95,
              dashArray: route.fallback ? "1 10" : undefined,
              lineCap: "round",
            }}
          />
        </>
      )}
      {markers}
      <Controller origin={origin} route={route} insets={insets} />
    </MapContainer>
  );
}
