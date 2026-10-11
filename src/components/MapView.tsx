import { useEffect, useMemo } from "react";
import {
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
import type { GeoPoint, Place, Route, Stop } from "../lib/types";
import { PRODUCT_META, primaryProduct } from "../lib/products";

const BERLIN: [number, number] = [52.5208, 13.4095];

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

// CARTO liefert ohne Key nur ein „API KEY REQUIRED“-Platzhalterbild.
const CARTO_KEY = import.meta.env.VITE_MAP_API_KEY;
const TILES = CARTO_KEY
  ? {
      url: `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(CARTO_KEY)}`,
      attribution: `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attributions">CARTO</a>`,
      maxZoom: 20,
    }
  : {
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    };

if (!CARTO_KEY) {
  console.warn(
    "VITE_MAP_API_KEY ist nicht gesetzt – es werden OSM-Standardkacheln statt CARTO Voyager genutzt. Siehe README.",
  );
}

function stopIcon(stop: Stop, active: boolean) {
  const p = primaryProduct(stop.products);
  const meta = PRODUCT_META[p];
  const size = active ? 38 : 30;
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="
        width:${size}px;height:${size}px;border-radius:999px;
        background:${meta.color};color:#fff;
        display:flex;align-items:center;justify-content:center;
        font:700 ${active ? 16 : 13}px/1 ui-sans-serif,system-ui,sans-serif;
        border:${active ? 3 : 2}px solid #fff;
        box-shadow:0 4px 12px rgba(15,23,42,.35);
        transition:all .15s ease;">${meta.symbol}</div>`,
  });
}

const originIcon = L.divIcon({
  className: "",
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  html: `<div style="position:relative;width:26px;height:26px;">
      <div style="position:absolute;inset:0;border-radius:999px;background:rgba(37,99,235,.25);animation:pulseRing 2s ease-out infinite;"></div>
      <div style="position:absolute;inset:7px;border-radius:999px;background:#2563eb;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);"></div>
    </div>`,
});

function Controller({ origin, route }: { origin: Place | null; route: Route | null }) {
  const map = useMap();

  useEffect(() => {
    if (route && route.coords.length > 1) {
      map.fitBounds(L.latLngBounds(route.coords), { padding: [70, 70], maxZoom: 17 });
    } else if (origin) {
      map.flyTo([origin.lat, origin.lon], 15, { duration: 0.9 });
    }
  }, [map, origin, route]);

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

export default function MapView({
  origin,
  stops,
  selected,
  route,
  radius,
  onSelect,
  onPick,
}: {
  origin: Place | null;
  stops: Stop[];
  selected: Stop | null;
  route: Route | null;
  radius: number;
  onSelect: (s: Stop) => void;
  onPick: (p: GeoPoint) => void;
}) {
  const markers = useMemo(
    () =>
      stops.map((s) => (
        <Marker
          key={s.id}
          position={[s.lat, s.lon]}
          icon={stopIcon(s, selected?.id === s.id)}
          zIndexOffset={selected?.id === s.id ? 1000 : 0}
          eventHandlers={{ click: () => onSelect(s) }}
          title={s.name}
        >
          <Tooltip direction="top" offset={[0, -16]} opacity={1}>
            <span className="text-[12px] font-semibold">{s.name}</span>
            <span className="text-[11px] text-slate-500"> · {s.distance} m</span>
          </Tooltip>
        </Marker>
      )),
    [stops, selected, onSelect],
  );

  return (
    <MapContainer
      center={BERLIN}
      zoom={12}
      zoomControl={false}
      className="h-full w-full bg-slate-200"
      preferCanvas
    >
      <TileLayer url={TILES.url} attribution={TILES.attribution} maxZoom={TILES.maxZoom} />
      <ZoomControl position="bottomright" />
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
          <Marker position={[origin.lat, origin.lon]} icon={originIcon} zIndexOffset={1200} />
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
      <Controller origin={origin} route={route} />
    </MapContainer>
  );
}
