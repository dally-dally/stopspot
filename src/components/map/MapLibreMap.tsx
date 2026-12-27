import { useEffect, useRef, useState } from "react";
import {
  AttributionControl,
  LngLatBounds,
  Map as MlMap,
  Marker,
  NavigationControl,
  Popup,
  type ExpressionSpecification,
  type GeoJSONSource,
  setWorkerUrl,
  type MapMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// MapLibre looks for the worker next to its module, but Vite's dep optimizer moves the module.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { GeoPoint, Product, Stop } from "../../lib/types";
import { PRODUCTS } from "../../lib/types";
import { PRODUCT_META, formatDistance, primaryProduct } from "../../lib/products";
import { prefersReducedMotion } from "../../hooks/useMediaQuery";
import type { Feature as GeoFeature, FeatureCollection, Geometry } from "geojson";
import type { LineView } from "../../hooks/useLine";
import { shortDestination } from "../../lib/departures";
import { BERLIN, TOUCH_TARGET, type MapViewProps } from "./types";

setWorkerUrl(workerUrl);

/** Vector maps from OpenFreeMap: free, no key, no usage limit. */
const STYLES = {
  positron: "https://tiles.openfreemap.org/styles/positron",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
  bright: "https://tiles.openfreemap.org/styles/bright",
  dark: "https://tiles.openfreemap.org/styles/dark",
} as const;
type StyleName = keyof typeof STYLES;

/** Switchable via URL for comparison, e.g. ?style=liberty */
function styleFromUrl(): StyleName {
  const s = new URLSearchParams(window.location.search).get("style");
  return s && s in STYLES ? (s as StyleName) : "positron";
}

/* -------------------------------------------------------------- Icons */

const iconName = (p: Product, active: boolean) => `stop-${p}${active ? "-active" : ""}`;

/**
 * Stop icons as bitmaps (drawn as a circle with a white border and a shadow). This way,
 * characters like ⛴ that are missing from the map fonts work too.
 */
function drawStopIcon(p: Product, active: boolean, ratio: number): ImageData {
  const meta = PRODUCT_META[p];
  const size = active ? 38 : 30;
  const border = active ? 3 : 2;
  const pad = 12; // Room for the shadow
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
          // selected stop on top, then the nearest ones
          sort: active ? 1e6 : -s.distance,
        },
      };
    }),
  );
}

/** Circle as a polygon (MapLibre has no circles in meters). */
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

function lineFeatures({ trip, boarding, color }: LineView) {
  if (!trip) return { path: collection([]), stops: collection([]) };
  const split = trip.stops[boarding].pathIndex;
  const segment = (coordinates: [number, number][], passed: boolean): Feature[] =>
    coordinates.length < 2
      ? []
      : [{ type: "Feature", geometry: { type: "LineString", coordinates }, properties: { color, passed } }];
  return {
    path: collection([
      ...segment(trip.path.slice(0, split + 1), true),
      ...segment(trip.path.slice(split), false),
    ]),
    stops: collection(
      trip.stops.map((s, i) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [s.lon, s.lat] },
        properties: {
          name: shortDestination(s.name),
          color,
          passed: i < boarding,
          here: i === boarding,
          // Labels: boarding stop and both ends win where they collide
          sort: i === boarding ? 0 : i === 0 || i === trip.stops.length - 1 ? 1 : 2,
        },
      })),
    ),
  };
}

const EMPTY = collection([]);

function setData(map: MlMap, source: string, data: FeatureCollection | Feature) {
  (map.getSource(source) as GeoJSONSource | undefined)?.setData(data);
}

/** Our own layers; radius below the street names, route and stops at the very top. */
function addLayers(map: MlMap) {
  for (const id of ["radius", "route", "stops", "line", "line-stops"]) map.addSource(id, { type: "geojson", data: EMPTY });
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
  const faded = (value: number) =>
    ["case", ["get", "passed"], value, 1] as ExpressionSpecification;
  map.addLayer({
    id: "line-casing",
    type: "line",
    source: "line",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#fff", "line-width": 9, "line-opacity": faded(0.6) },
  });
  map.addLayer({
    id: "line-path",
    type: "line",
    source: "line",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": ["get", "color"], "line-width": 5, "line-opacity": faded(0.35) },
  });
  map.addLayer({
    id: "line-stops",
    type: "circle",
    source: "line-stops",
    paint: {
      "circle-radius": ["case", ["get", "here"], 8, 4],
      "circle-color": "#fff",
      "circle-stroke-color": ["get", "color"],
      "circle-stroke-width": ["case", ["get", "here"], 5, 2.5],
      "circle-stroke-opacity": faded(0.4),
    },
  });
  map.addLayer({
    id: "line-labels",
    type: "symbol",
    source: "line-stops",
    layout: {
      "text-field": ["get", "name"],
      "text-font": ["Noto Sans Regular"],
      "text-size": 12,
      "text-variable-anchor": ["left", "right", "top", "bottom"],
      "text-radial-offset": 0.9,
      "symbol-sort-key": ["get", "sort"],
    },
    paint: {
      "text-color": "#0f172a",
      "text-halo-color": "#fff",
      "text-halo-width": 1.5,
      "text-opacity": faded(0.55),
    },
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

/* ---------------------------------------------------------- Component */

function originElement() {
  const el = document.createElement("div");
  // not clickable: taps go to the stops below or to the map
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
  line,
  onSelect,
  onPick,
  insets = {},
  touch = false,
  showAttribution = true,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);

  // Event handlers are registered once and read the current values from here.
  const latest = useRef({ stops, onSelect, onPick, touch, insets, line });
  useEffect(() => {
    latest.current = { stops, onSelect, onPick, touch, insets, line };
  });

  // Create the map
  useEffect(() => {
    const m = new MlMap({
      container: containerRef.current!,
      style: STYLES[styleFromUrl()],
      center: [BERLIN.lon, BERLIN.lat],
      zoom: 11,
      attributionControl: false,
      // North stays up as in Citymapper: rotating by gesture confuses more than it helps.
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

    // Tap: nearest stop within the tap area, otherwise set the origin.
    m.on("click", (e: MapMouseEvent) => {
      // While looking at a line, a stray tap must not move the origin and throw the view away
      if (latest.current.line?.trip) return;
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

    // Tooltip for mouse only
    const tooltip = new Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 18,
      className: "stop-tooltip",
    });
    m.on("mousemove", "stops", (e) => {
      // Touch devices also report taps as mouse movement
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

  // Controls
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

  // Stops. They and the route stay until there is a line to show instead.
  const lineOpen = !!line?.trip;
  useEffect(() => {
    if (map) setData(map, "stops", lineOpen ? EMPTY : stopFeatures(stops, selected?.id));
  }, [map, stops, selected, lineOpen]);

  // Line of a departure
  useEffect(() => {
    if (!map) return;
    const features = line ? lineFeatures(line) : null;
    setData(map, "line", features?.path ?? EMPTY);
    setData(map, "line-stops", features?.stops ?? EMPTY);
  }, [map, line]);

  // Origin and radius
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

  // Walking route
  useEffect(() => {
    if (!map) return;
    setData(
      map,
      "route",
      route && !lineOpen
        ? {
            type: "Feature",
            geometry: { type: "LineString", coordinates: route.coords.map(([lat, lon]) => [lon, lat]) },
            properties: {},
          }
        : EMPTY,
    );
    // Straight line (routing unavailable) dotted
    map.setPaintProperty("route-line", "line-dasharray", route?.fallback ? [0, 2] : [1, 0]);
  }, [map, route, lineOpen]);

  // Camera: fit the route if there is one, otherwise fly to the origin
  const sidePanel = (insets.left ?? 0) > 0;
  // The line is fitted once per trip, not again on every refresh of its times
  const linePath = line?.trip ? line.departure.trip?.id : null;
  useEffect(() => {
    if (!map) return;
    // Only the value at the time of the change counts – dragging the sheet does not move the map.
    const { bottom = 0, left = 0 } = latest.current.insets;
    const animate = !prefersReducedMotion();
    const path = latest.current.line?.trip?.path;
    if (linePath && path) {
      const bounds = new LngLatBounds();
      for (const point of path) bounds.extend(point);
      map.fitBounds(bounds, {
        padding: { top: touch ? 90 : 40, left: 40 + left, right: 100, bottom: 40 + bottom },
        animate,
      });
    } else if (route && route.coords.length > 1) {
      const bounds = new LngLatBounds();
      for (const [lat, lon] of route.coords) bounds.extend([lon, lat]);
      map.fitBounds(bounds, {
        padding: { top: 70, left: 70 + left, right: 70, bottom: 70 + bottom },
        maxZoom: 16,
        animate,
      });
    } else if (origin) {
      // Origin in the center of the visible part of the map
      const camera = {
        center: [origin.lon, origin.lat] as [number, number],
        // MapLibre uses 512px tiles, hence one zoom level less than with 256px raster maps
        zoom: 14,
        offset: [left / 2, -bottom / 2] as [number, number],
      };
      if (animate) map.flyTo({ ...camera, duration: 900 });
      else map.easeTo({ ...camera, duration: 0 });
    }
    // Side panel appears/disappears on rotation → fit again
  }, [map, origin, route, sidePanel, linePath, touch]);

  return <div ref={containerRef} className="h-full w-full bg-slate-200" />;
}
