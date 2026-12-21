import { useEffect, useRef, useState } from "react";
import {
  AttributionControl,
  LngLatBounds,
  Map as MlMap,
  Marker,
  NavigationControl,
  Popup,
  type GeoJSONSource,
  setWorkerUrl,
  type MapMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// MapLibre sucht den Worker neben seinem Modul; Vites Dep-Optimizer verschiebt das Modul aber.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { GeoPoint, Product, Stop } from "../../lib/types";
import { PRODUCTS } from "../../lib/types";
import { PRODUCT_META, formatDistance, primaryProduct } from "../../lib/products";
import { prefersReducedMotion } from "../../hooks/useMediaQuery";
import type { Feature as GeoFeature, FeatureCollection, Geometry } from "geojson";
import { BERLIN, TOUCH_TARGET, type MapViewProps } from "./types";

setWorkerUrl(workerUrl);

/** Vektorkarten von OpenFreeMap: kostenlos, ohne Key, ohne Nutzungslimit. */
const STYLES = {
  positron: "https://tiles.openfreemap.org/styles/positron",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  bright: "https://tiles.openfreemap.org/styles/bright",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;
type StyleName = keyof typeof STYLES;

/** Zum Vergleichen per URL umschaltbar, z. B. ?style=liberty */
function styleFromUrl(): StyleName {
  const s = new URLSearchParams(window.location.search).get("style");
  return s && s in STYLES ? (s as StyleName) : "positron";
}

/* ------------------------------------------------------------- Symbole */

const iconName = (p: Product, active: boolean) => `stop-${p}${active ? "-active" : ""}`;

/**
 * Haltestellen-Symbole als Bitmaps, gezeichnet als Kreis, weißer Rand,
 * Schatten). So funktionieren auch Zeichen wie ⛴, die in den Karten-Schriften fehlen.
 */
function drawStopIcon(p: Product, active: boolean, ratio: number): ImageData {
  const meta = PRODUCT_META[p];
  const size = active ? 38 : 30;
  const border = active ? 3 : 2;
  const pad = 12; // Platz für den Schatten
  const box = (size + pad * 2) * ratio;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = box;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(ratio, ratio);
  const c = size / 2 + pad;

  ctx.shadowColor = "rgba(15,23,42,.35)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  ctx.arc(c, c, size / 2, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.shadowColor = "transparent";

  ctx.beginPath();
  ctx.arc(c, c, size / 2 - border, 0, Math.PI * 2);
  ctx.fillStyle = meta.color;
  ctx.fill();

  ctx.fillStyle = "#fff";
  ctx.font = `700 ${active ? 16 : 13}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(meta.symbol, c, c + 1);
  return ctx.getImageData(0, 0, box, box);
}

function addStopIcons(map: MlMap) {
  const ratio = Math.max(1, Math.ceil(window.devicePixelRatio || 1));
  for (const p of PRODUCTS) {
    for (const active of [false, true]) {
      const name = iconName(p, active);
      if (!map.hasImage(name)) map.addImage(name, drawStopIcon(p, active, ratio), { pixelRatio: ratio });
    }
  }
}

/* -------------------------------------------------------------- GeoJSON */

type Feature = GeoFeature<Geometry, Record<string, unknown>>;
const collection = (features: Feature[]): FeatureCollection => ({
  type: "FeatureCollection",
  features,
});

function stopFeatures(stops: Stop[], selectedId: string | undefined) {
  return collection(
    stops.map((s) => {
      const active = s.id === selectedId;
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: [s.lon, s.lat] },
        properties: {
          id: s.id,
          icon: iconName(primaryProduct(s.products), active),
          // gewählte Haltestelle oben, sonst die nächstgelegenen
          sort: active ? 1e6 : -s.distance,
        },
      };
    }),
  );
}

/** Kreis als Polygon (MapLibre kennt keine Kreise in Metern). */
function circlePolygon(center: GeoPoint, radius: number, steps = 96): Feature {
  const coords: [number, number][] = [];
  const dLat = radius / 111_320;
  const dLon = radius / (111_320 * Math.cos((center.lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    coords.push([center.lon + dLon * Math.cos(a), center.lat + dLat * Math.sin(a)]);
  }
  return { type: "Feature", geometry: { type: "Polygon", coordinates: [coords] }, properties: {} };
}

const EMPTY = collection([]);

function setData(map: MlMap, source: string, data: FeatureCollection | Feature) {
  (map.getSource(source) as GeoJSONSource | undefined)?.setData(data);
}

/** Eigene Ebenen; Umkreis unter die Straßennamen, Route und Haltestellen ganz oben. */
function addLayers(map: MlMap) {
  for (const id of ["radius", "route", "stops"]) map.addSource(id, { type: "geojson", data: EMPTY });
  const firstLabel = map.getStyle().layers.find((l) => l.type === "symbol")?.id;

  map.addLayer(
    {
      id: "radius-fill",
      type: "fill",
      source: "radius",
      paint: { "fill-color": "#3b82f6", "fill-opacity": 0.06 },
    },
    firstLabel,
  );
  map.addLayer(
    {
      id: "radius-line",
      type: "line",
      source: "radius",
      paint: { "line-color": "#2563eb", "line-width": 1, "line-opacity": 0.5 },
    },
    firstLabel,
  );
  map.addLayer({
    id: "route-casing",
    type: "line",
    source: "route",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#0f172a", "line-width": 8, "line-opacity": 0.25 },
  });
  map.addLayer({
    id: "route-line",
    type: "line",
    source: "route",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#2563eb", "line-width": 5, "line-opacity": 0.95 },
  });
  map.addLayer({
    id: "stops",
    type: "symbol",
    source: "stops",
    layout: {
      "icon-image": ["get", "icon"],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-sort-key": ["get", "sort"],
    },
  });
}

/* ---------------------------------------------------------- Komponente */

function originElement() {
  const el = document.createElement("div");
  // nicht klickbar: Taps gehen an darunterliegende Haltestellen bzw. die Karte
  el.style.cssText = "position:relative;width:26px;height:26px;pointer-events:none;";
  el.innerHTML = `
    <div class="origin-pulse" style="position:absolute;inset:0;border-radius:999px;background:rgba(37,99,235,.25);animation:pulseRing 2s ease-out infinite;"></div>
    <div style="position:absolute;inset:7px;border-radius:999px;background:#2563eb;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);"></div>`;
  return el;
}

function tooltipContent(stop: Stop) {
  const root = document.createElement("div");
  const name = document.createElement("span");
  name.className = "text-[12px] font-semibold";
  name.textContent = stop.name;
  const dist = document.createElement("span");
  dist.className = "text-[11px] text-slate-500";
  dist.textContent = ` · ${formatDistance(stop.distance)}`;
  root.append(name, dist);
  return root;
}

export default function MapLibreMap({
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
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);

  // Ereignis-Handler werden einmal registriert und lesen die aktuellen Werte hieraus.
  const latest = useRef({ stops, onSelect, onPick, touch, insets });
  useEffect(() => {
    latest.current = { stops, onSelect, onPick, touch, insets };
  });

  // Karte anlegen
  useEffect(() => {
    const m = new MlMap({
      container: containerRef.current!,
      style: STYLES[styleFromUrl()],
      center: [BERLIN.lon, BERLIN.lat],
      zoom: 11,
      attributionControl: false,
      // Nordung fest wie bei Citymapper: Drehen per Geste verwirrt mehr, als es nützt.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
    });
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();

    m.on("load", () => {
      addStopIcons(m);
      addLayers(m);
      setMap(m);
    });

    const byId = (id: unknown) => latest.current.stops.find((s) => s.id === id);

    // Tap: nächstgelegene Haltestelle innerhalb der Tap-Fläche, sonst Startpunkt setzen.
    m.on("click", (e: MapMouseEvent) => {
      const r = latest.current.touch ? TOUCH_TARGET / 2 : 16;
      const hits = m.queryRenderedFeatures(
        [
          [e.point.x - r, e.point.y - r],
          [e.point.x + r, e.point.y + r],
        ],
        { layers: ["stops"] },
      );
      let best: Stop | undefined;
      let bestDist = Infinity;
      for (const f of hits) {
        const stop = byId(f.properties.id);
        if (!stop) continue;
        const d = m.project([stop.lon, stop.lat]).dist(e.point);
        if (d < bestDist) {
          best = stop;
          bestDist = d;
        }
      }
      if (best && bestDist <= r) latest.current.onSelect(best);
      else latest.current.onPick({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    });

    // Tooltip nur mit Maus
    const tooltip = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 18,
      className: "stop-tooltip",
    });
    m.on("mousemove", "stops", (e) => {
      // Touch-Geräte melden Taps auch als Mausbewegung
      if (latest.current.touch) return;
      const stop = byId(e.features?.[0]?.properties.id);
      if (!stop) return;
      m.getCanvas().style.cursor = "pointer";
      tooltip.setLngLat([stop.lon, stop.lat]).setDOMContent(tooltipContent(stop)).addTo(m);
    });
    m.on("mouseleave", "stops", () => {
      m.getCanvas().style.cursor = "";
      tooltip.remove();
    });

    return () => {
      setMap(null);
      m.remove();
    };
  }, []);

  // Bedienelemente
  useEffect(() => {
    if (!map) return;
    const controls = [
      ...(showAttribution ? [new AttributionControl({ compact: touch })] : []),
      ...(!touch ? [new NavigationControl({ showCompass: false })] : []),
    ];
    for (const c of controls) map.addControl(c, "bottom-right");
    return () => {
      for (const c of controls) map.removeControl(c);
    };
  }, [map, showAttribution, touch]);

  // Haltestellen
  useEffect(() => {
    if (map) setData(map, "stops", stopFeatures(stops, selected?.id));
  }, [map, stops, selected]);

  // Startpunkt und Umkreis
  useEffect(() => {
    if (!map || !origin) {
      if (map) setData(map, "radius", EMPTY);
      return;
    }
    setData(map, "radius", circlePolygon(origin, radius));
    const marker = new Marker({ element: originElement() })
      .setLngLat([origin.lon, origin.lat])
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, origin, radius]);

  // Fußweg
  useEffect(() => {
    if (!map) return;
    setData(
      map,
      "route",
      route
        ? {
            type: "Feature",
            geometry: { type: "LineString", coordinates: route.coords.map(([lat, lon]) => [lon, lat]) },
            properties: {},
          }
        : EMPTY,
    );
    // Luftlinie (Routing nicht erreichbar) gepunktet
    map.setPaintProperty("route-line", "line-dasharray", route?.fallback ? [0, 2] : [1, 0]);
  }, [map, route]);

  // Kamera: bei Route einpassen, sonst zum Startpunkt fliegen
  const sidePanel = (insets.left ?? 0) > 0;
  useEffect(() => {
    if (!map) return;
    // Nur der Wert zum Zeitpunkt des Wechsels zählt – Ziehen am Sheet bewegt die Karte nicht.
    const { bottom = 0, left = 0 } = latest.current.insets;
    const animate = !prefersReducedMotion();
    if (route && route.coords.length > 1) {
      const bounds = new LngLatBounds();
      for (const [lat, lon] of route.coords) bounds.extend([lon, lat]);
      map.fitBounds(bounds, {
        padding: { top: 70, left: 70 + left, right: 70, bottom: 70 + bottom },
        maxZoom: 16,
        animate,
      });
    } else if (origin) {
      // Startpunkt in die Mitte des sichtbaren Kartenteils
      const camera = {
        center: [origin.lon, origin.lat] as [number, number],
        // MapLibre rechnet mit 512er-Kacheln, daher ein Zoom-Level weniger als bei 256er-Rasterkarten
        zoom: 14,
        offset: [left / 2, -bottom / 2] as [number, number],
      };
      if (animate) map.flyTo({ ...camera, duration: 900 });
      else map.easeTo({ ...camera, duration: 0 });
    }
    // Seitenpanel kommt/geht beim Drehen → neu einpassen
  }, [map, origin, route, sidePanel]);

  return <div ref={containerRef} className="h-full w-full bg-slate-200" />;
}
